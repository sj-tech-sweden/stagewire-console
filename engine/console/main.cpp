// The console as a program on this computer. It runs the console's rules (app/dist/host.js) and sends
// the DMX they come up with through QLC+'s output plugins. The screen is a web page that it serves to
// this computer only. When the screen freezes or closes, the lights go on.
//
//   console [--port 7790] [--app <folder with index.html, host.js and plugins>] [--data <folder>]
//
// The desktop app (desktop/) starts it and shows the screen. It stops on POST /quit, not when the app is
// gone, so the lights survive that too.
//
// Three things run side by side: the rules in the main thread, 50 times a second; the sender in a
// thread of its own, which keeps sending the last levels if the rules are late; and the screen, which
// is a browser. QLC+'s own clock and mixing are not used, because the rules do all of that.

#include <QCommandLineParser>
#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QJSEngine>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QMap>
#include <QMutex>
#include <QNetworkInterface>
#include <QSaveFile>
#include <QStandardPaths>
#include <QSysInfo>
#include <QTcpServer>
#include <QTcpSocket>
#include <QTimer>
#include <QWebSocket>
#include <QWebSocketCorsAuthenticator>
#include <QWebSocketServer>
#include <algorithm>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdio>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#ifdef Q_OS_WIN
#define NOMINMAX
#include <windows.h>
#include <mmsystem.h>
#endif
#ifdef Q_OS_MACOS
#include <mach/mach.h>
#include <mach/mach_time.h>
#include <objc/message.h>
#include <pthread.h>
#include <pthread/qos.h>
#endif

#include "doc.h"
#include "ioplugincache.h"
#include "ltc.h"
#include "midi.h"
#include "outputpatch.h"
#include "qlcioplugin.h"
#include "web.h"

static const int FRAME_MS = 20;

// A Mac puts the timers of a program without a window together to save power, and may let it nap.
// Ask for exact timers on this thread. On Windows, go before other programs when it is busy.
static void keepTime()
{
#ifdef Q_OS_MACOS
    pthread_set_qos_class_self_np(QOS_CLASS_USER_INTERACTIVE, 0);
#elif defined(Q_OS_WIN)
    SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_HIGHEST);
#endif
}

// The sender gets what sound programs get: a promise from macOS to wake it on time. An ordinary
// sleep came up to 76 ms late on GitHub's Macs.
static void keepBeat()
{
#ifdef Q_OS_MACOS
    mach_timebase_info_data_t base;
    mach_timebase_info(&base);
    const double perMs = 1e6 * base.denom / base.numer;
    thread_time_constraint_policy_data_t want;
    want.period = uint32_t(FRAME_MS * perMs);
    want.computation = uint32_t(1 * perMs);
    want.constraint = uint32_t(4 * perMs);
    want.preemptible = 1;
    if (thread_policy_set(pthread_mach_thread_np(pthread_self()), THREAD_TIME_CONSTRAINT_POLICY,
                          reinterpret_cast<thread_policy_t>(&want), THREAD_TIME_CONSTRAINT_POLICY_COUNT) != KERN_SUCCESS)
        fprintf(stderr, "macOS refused exact timing for the sender\n");
#elif defined(Q_OS_WIN)
    SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL);
#endif
}

static void waitUntil(std::chrono::steady_clock::time_point when)
{
#ifdef Q_OS_MACOS
    mach_timebase_info_data_t base;
    mach_timebase_info(&base);
    const double ns = std::chrono::duration<double, std::nano>(when - std::chrono::steady_clock::now()).count();
    if (ns > 0)
        mach_wait_until(mach_absolute_time() + uint64_t(ns * base.denom / base.numer));
#else
    std::this_thread::sleep_until(when);
#endif
}

// Exact timers for the whole program, also when its window is hidden. It also keeps the Mac from going to sleep by itself during a show.
static void stayAwake()
{
#ifdef Q_OS_MACOS
    const auto get = reinterpret_cast<id (*)(id, SEL)>(objc_msgSend);
    const auto text = reinterpret_cast<id (*)(id, SEL, const char *)>(objc_msgSend);
    const auto begin = reinterpret_cast<id (*)(id, SEL, uint64_t, id)>(objc_msgSend);
    const id info = get(reinterpret_cast<id>(objc_getClass("NSProcessInfo")), sel_registerName("processInfo"));
    const id why = text(reinterpret_cast<id>(objc_getClass("NSString")), sel_registerName("stringWithUTF8String:"), "Sending DMX to the lights");
    const uint64_t userInitiated = 0x00FFFFFF, latencyCritical = 0xFF00000000;
    get(begin(info, sel_registerName("beginActivityWithOptions:reason:"), userInitiated | latencyCritical, why), sel_registerName("retain"));
#elif defined(Q_OS_WIN)
    SetPriorityClass(GetCurrentProcess(), HIGH_PRIORITY_CLASS);
#ifdef PROCESS_POWER_THROTTLING_CURRENT_VERSION
    // Full speed and exact timers, not the power saving that background programs get
    PROCESS_POWER_THROTTLING_STATE power = {};
    power.Version = PROCESS_POWER_THROTTLING_CURRENT_VERSION;
    power.ControlMask = PROCESS_POWER_THROTTLING_EXECUTION_SPEED;
#ifdef PROCESS_POWER_THROTTLING_IGNORE_TIMER_RESOLUTION
    power.ControlMask |= PROCESS_POWER_THROTTLING_IGNORE_TIMER_RESOLUTION;
#endif
    SetProcessInformation(GetCurrentProcess(), ProcessPowerThrottling, &power, sizeof(power));
#endif
#endif
}

static double seconds()
{
    return std::chrono::duration<double>(std::chrono::steady_clock::now().time_since_epoch()).count();
}

// How long things take, printed every other second with --times: name, times, usual and longest in ms
class Times
{
public:
    bool on = false;
    void add(const char *name, double since)
    {
        if (!on)
            return;
        const double now = seconds();
        QMutexLocker locker(&m_mutex);
        m_took[name].push_back((now - since) * 1000);
        if (now - m_printed < 2)
            return;
        m_printed = now;
        fprintf(stderr, "TIMES");
        for (auto &[what, took] : m_took)
        {
            std::sort(took.begin(), took.end());
            fprintf(stderr, "  %s %dx %.1f/%.1f", what.c_str(), int(took.size()), took[took.size() / 2], took.back());
        }
        fprintf(stderr, "\n");
        m_took.clear();
    }

private:
    QMutex m_mutex;
    std::map<std::string, std::vector<double>> m_took;
    double m_printed = 0;
};
static Times times;

static QByteArray readFile(const QString &path)
{
    QFile file(path);
    return file.open(QIODevice::ReadOnly) ? file.readAll() : QByteArray();
}

static bool writeFile(const QString &path, const QByteArray &data, bool secret = false)
{
    // Written next to the old one and then swapped, so a crash can't leave half a show
    QSaveFile file(path);
    if (!file.open(QIODevice::WriteOnly))
        return false;
    if (secret) // before anything is in it
        file.setPermissions(QFileDevice::ReadOwner | QFileDevice::WriteOwner);
    return file.write(data) == data.size() && file.commit();
}

// Writes files in a thread of its own. A slow disk can take a second, and the effects must go on.
class Saver
{
public:
    Saver() : m_thread([this] { loop(); }) {}
    ~Saver() // what is waiting is still written
    {
        {
            std::lock_guard<std::mutex> lock(m_mutex);
            m_running = false;
        }
        m_wake.notify_one();
        m_thread.join();
    }
    void save(const QString &path, const QByteArray &data, bool secret = false)
    {
        {
            std::lock_guard<std::mutex> lock(m_mutex);
            m_waiting[path] = {data, secret}; // only the newest counts
        }
        m_wake.notify_one();
    }

private:
    void loop()
    {
        std::unique_lock<std::mutex> lock(m_mutex);
        for (;;)
        {
            m_wake.wait(lock, [this] { return !m_running || !m_waiting.empty(); });
            if (m_waiting.empty())
                return;
            const auto next = m_waiting.extract(m_waiting.begin());
            lock.unlock();
            const double from = seconds();
            if (!writeFile(next.key(), next.mapped().first, next.mapped().second))
                fprintf(stderr, "could not save %s\n", qPrintable(next.key()));
            times.add("write", from);
            lock.lock();
        }
    }

    std::mutex m_mutex;
    std::condition_variable m_wake;
    std::map<QString, std::pair<QByteArray, bool>> m_waiting;
    bool m_running = true;
    std::thread m_thread; // last, so that everything it uses is there when it starts
};

// Sends the levels to the lights, through QLC+'s sACN or Art-Net plugin.
class Lights
{
public:
    Lights(IOPluginCache *plugins, const QString &settings, Saver *saver) : m_plugins(plugins), m_file(settings), m_saver(saver)
    {
        m_set = QJsonDocument::fromJson(readFile(settings)).object();
        m_thread = std::thread([this] { loop(); });
    }
    ~Lights()
    {
        m_running = false;
        m_thread.join();
        close();
    }

    /** New levels: [universe, ArrayBuffer, universe, ArrayBuffer, ...] */
    void show(const QJSValue &frame)
    {
        QMap<int, QByteArray> levels;
        const int length = frame.property("length").toInt();
        for (int i = 0; i + 1 < length; i += 2)
            levels[frame.property(i).toInt()] = qjsvalue_cast<QByteArray>(frame.property(i + 1));
        QMutexLocker locker(&m_mutex);
        const bool other = levels.keys() != m_levels.keys();
        m_levels = levels;
        if (other)
            reopen();
    }

    void set(const QJsonObject &wanted)
    {
        m_set = wanted;
        m_saver->save(m_file, QJsonDocument(wanted).toJson());
        QMutexLocker locker(&m_mutex);
        reopen();
    }

    QJsonObject status()
    {
        const QStringList there = addresses(); // slow on some computers, so the sender doesn't wait for it
        QMutexLocker locker(&m_mutex);
        // A network that comes or goes changes the numbers of the plugin's outputs
        if (there != m_addresses)
            reopen();
        QJsonObject out = m_set;
        out["networks"] = m_networks;
        out["problem"] = m_problem;
        out["universes"] = int(m_patches.size());
        const double passed = seconds() - m_countedAt;
        if (passed > 0.9)
        {
            m_rate = qRound(m_count / passed);
            m_count = 0;
            m_countedAt = seconds();
        }
        out["rate"] = m_rate;
        return out;
    }

private:
    static QStringList addresses()
    {
        QStringList list;
        for (const QHostAddress &a : QNetworkInterface::allAddresses())
            if (a.protocol() == QAbstractSocket::IPv4Protocol)
                list << a.toString();
        list.sort();
        return list;
    }

    void close()
    {
        for (const auto &patch : m_patches)
            patch.second->set(nullptr, QLCIOPlugin::invalidLine());
        m_patches.clear();
    }

    /** Opens an output for every universe. The plugin's list of networks is only read while all are closed. */
    void reopen()
    {
        close();
        m_problem = QString();
        m_addresses = addresses();
        m_networks = QJsonArray();
        for (const QNetworkInterface &card : QNetworkInterface::allInterfaces())
            for (const QNetworkAddressEntry &entry : card.addressEntries())
                if (entry.ip().protocol() == QAbstractSocket::IPv4Protocol && card.flags().testFlag(QNetworkInterface::IsUp))
                    m_networks.append(QJsonObject{{"address", entry.ip().toString()}, {"name", card.humanReadableName()}});

        const QString protocol = m_set["protocol"].toString(), network = m_set["network"].toString(), target = m_set["target"].toString();
        if (protocol != "sacn" && protocol != "artnet")
            return;
        QLCIOPlugin *plugin = m_plugins->plugin(protocol == "sacn" ? "E1.31" : "ArtNet");
        const int line = plugin && m_addresses.contains(network) ? plugin->outputs().indexOf(network) : -1;
        if (line < 0)
        {
            m_problem = plugin ? QString("The network %1 is not there").arg(network) : QString("The output plugin is missing");
            return;
        }
        for (int universe : m_levels.keys())
        {
            auto patch = std::make_unique<OutputPatch>(quint32(universe - 1));
            if (!patch->set(plugin, quint32(line)))
            {
                m_problem = QString("Universe %1 can't be sent on %2").arg(universe).arg(network);
                continue;
            }
            if (protocol == "sacn")
            {
                patch->setPluginParameter("multicast", target.isEmpty());
                if (target.isEmpty())
                    patch->setPluginParameter("mcastFullIP", QString("239.255.%1.%2").arg(universe >> 8).arg(universe & 255));
                else
                    patch->setPluginParameter("ucastIP", target);
            }
            else if (!target.isEmpty() || network == "127.0.0.1") // a computer has no broadcast to itself
                patch->setPluginParameter("outputIP", target.isEmpty() ? network : target);
            m_patches[universe] = std::move(patch);
        }
        m_sent.clear();
    }

    void loop()
    {
        keepBeat();
        auto next = std::chrono::steady_clock::now();
        for (int frame = 0; m_running; frame++)
        {
            // The Art-Net plugin only sends what changed. Say so ten times a second anyway, because a
            // packet that gets lost would otherwise leave a light at the wrong level.
            const bool repeat = frame % 5 == 0;
            const double from = seconds();
            {
                QMutexLocker locker(&m_mutex);
                for (const auto &patch : m_patches)
                {
                    const QByteArray &now = m_levels[patch.first];
                    patch.second->dump(quint32(patch.first - 1), now, repeat || m_sent.value(patch.first) != now);
                    m_sent[patch.first] = now;
                }
                m_count += !m_patches.empty();
            }
            times.add("send", from);
            next += std::chrono::milliseconds(FRAME_MS);
            // After a pause, such as a computer that slept, start again instead of catching up
            if (next < std::chrono::steady_clock::now())
                next = std::chrono::steady_clock::now();
            const double due = seconds() + std::chrono::duration<double>(next - std::chrono::steady_clock::now()).count();
            waitUntil(next);
            times.add("late", due);
        }
    }

    IOPluginCache *m_plugins;
    QString m_file;
    Saver *m_saver;
    QJsonObject m_set;
    QMutex m_mutex;
    QMap<int, QByteArray> m_levels, m_sent;
    std::map<int, std::unique_ptr<OutputPatch>> m_patches;
    QStringList m_addresses;
    QJsonArray m_networks;
    QString m_problem;
    int m_count = 0, m_rate = 0;
    double m_countedAt = 0;
    std::atomic<bool> m_running{true};
    std::thread m_thread;
};

// What the rules can reach outside themselves
class Outside : public QObject
{
    Q_OBJECT
public:
    Outside(Lights *lights, Midi *midi, Sound *sound, Web *web, const QDir &data, Saver *saver)
        : m_lights(lights), m_midi(midi), m_sound(sound), m_web(web), m_data(data), m_saver(saver) {}
    QMap<int, QWebSocket *> screens;

    Q_INVOKABLE void send(int screen, const QString &text)
    {
        if (QWebSocket *socket = screens.value(screen))
            socket->sendTextMessage(text);
    }
    Q_INVOKABLE void save(const QString &show)
    {
        m_saver->save(m_data.filePath("show.json"), show.toUtf8());
    }
    Q_INVOKABLE QString lights(const QString &set)
    {
        if (!set.isEmpty())
            m_lights->set(QJsonDocument::fromJson(set.toUtf8()).object());
        return QJsonDocument(m_lights->status()).toJson(QJsonDocument::Compact);
    }
    Q_INVOKABLE QString midiPorts()
    {
        return QJsonDocument(QJsonArray::fromStringList(m_midi->ports())).toJson(QJsonDocument::Compact);
    }
    Q_INVOKABLE bool midiOpen(const QString &name, bool on)
    {
        return m_midi->open(name, on);
    }
    Q_INVOKABLE void midiSend(const QString &name, const QList<int> &bytes)
    {
        m_midi->send(name, Midi::Bytes(bytes.begin(), bytes.end()));
    }
    Q_INVOKABLE void saveMidi(const QString &settings)
    {
        m_saver->save(m_data.filePath("midi.json"), settings.toUtf8());
    }
    // Timecode
    Q_INVOKABLE QString sound(const QString &wanted)
    {
        return m_sound->set(QJsonDocument::fromJson(wanted.toUtf8()).object());
    }
    Q_INVOKABLE void saveTimecode(const QString &settings)
    {
        m_saver->save(m_data.filePath("timecode.json"), settings.toUtf8());
    }
    // StageWire
    Q_INVOKABLE void http(int id, const QString &method, const QString &url, const QString &headers, const QString &body)
    {
        m_web->request(id, method, url, headers, body);
    }
    Q_INVOKABLE void socketOpen(const QString &url)
    {
        m_web->open(url);
    }
    Q_INVOKABLE void socketSend(const QString &text)
    {
        m_web->send(text);
    }
    Q_INVOKABLE void socketClose()
    {
        m_web->close();
    }
    Q_INVOKABLE void saveStagewire(const QString &settings)
    {
        m_saver->save(m_data.filePath("stagewire.json"), settings.toUtf8(), true);
    }
    Q_INVOKABLE QString computer()
    {
        return QSysInfo::machineHostName().section('.', 0, 0);
    }

private:
    Lights *m_lights;
    Midi *m_midi;
    Sound *m_sound;
    Web *m_web;
    QDir m_data;
    Saver *m_saver;
};

int main(int argc, char **argv)
{
    QCoreApplication app(argc, argv);
    app.setApplicationName("StageWire Console");
#ifdef Q_OS_MACOS
    app.addLibraryPath(app.applicationDirPath() + "/../PlugIns"); // where Qt finds its secure connections (package.py)
#endif
    qInstallMessageHandler([](QtMsgType type, const QMessageLogContext &, const QString &text) {
        if (type >= QtWarningMsg && !text.contains("contain an I/O plugin"))
            fprintf(stderr, "%s\n", qPrintable(text));
    });
#ifdef Q_OS_WIN
    timeBeginPeriod(1); // Windows times in steps of 16 ms unless a program asks for better
#endif
    QCommandLineParser options;
    options.addHelpOption();
    options.addOptions({{"port", "Port of the screen", "port", "7790"},
                        {"app", "Folder with index.html, host.js and plugins", "folder", QCoreApplication::applicationDirPath()},
                        {"data", "Folder for the show and the settings", "folder", QStandardPaths::writableLocation(QStandardPaths::AppDataLocation)}});
    options.addOption({"times", "Print how long things take"});
    options.addOption({"pretend-midi", "Take MIDI controllers from the input instead of real ones, for tests"});
    options.addOption({"pretend-sound", "Take the sound of timecode from a WAV file instead of a real input, for tests", "file"});
    options.process(app);
    times.on = options.isSet("times");
    const QDir files(options.value("app")), data(options.value("data"));
    const QString address = QString("http://127.0.0.1:%1").arg(options.value("port"));

    QTcpServer server;
    if (!server.listen(QHostAddress::LocalHost, options.value("port").toUShort()))
    {
        // Most likely it runs already
        fprintf(stderr, "port %s is taken: %s\n", qPrintable(options.value("port")), qPrintable(server.errorString()));
        return 3;
    }
    QByteArray page = readFile(files.filePath("index.html"));
    const QByteArray rules = readFile(files.filePath("host.js"));
    if (page.isEmpty() || rules.isEmpty() || !data.mkpath("."))
        return fprintf(stderr, "index.html or host.js is missing in %s, or %s can't be made\n", qPrintable(files.path()), qPrintable(data.path())), 1;
    page.replace("<head>", "<head><meta name=\"console-engine\" content=\"1\">"); // tells the page that we are here

    Doc doc(&app);
    doc.ioPluginCache()->load(QDir(files.filePath("plugins")));
    Saver saver;
    Lights lights(doc.ioPluginCache(), data.filePath("lights.json"), &saver);
    std::function<void()> heard; // what a controller sent is handled below, in this thread
    Midi midi([&app, &heard] { QMetaObject::invokeMethod(&app, [&heard] { heard(); }, Qt::QueuedConnection); }, options.isSet("pretend-midi"));
    Web web; // the connection to StageWire
    std::function<void()> read; // and so are the times in the sound
    Sound sound([&app, &read] { QMetaObject::invokeMethod(&app, [&read] { read(); }, Qt::QueuedConnection); }, options.value("pretend-sound"));
    Outside outside(&lights, &midi, &sound, &web, data, &saver);
    QJSEngine::setObjectOwnership(&outside, QJSEngine::CppOwnership);

    QJSEngine js;
    js.installExtensions(QJSEngine::ConsoleExtension);
    js.globalObject().setProperty("globalThis", js.globalObject());
    auto check = [](const QJSValue &value, const char *where) {
        if (value.isError())
            fprintf(stderr, "%s: %s\n%s\n", where, qPrintable(value.toString()), qPrintable(value.property("stack").toString()));
        return !value.isError();
    };
    if (!check(js.evaluate(QString::fromUtf8(rules), "host.js"), "host.js"))
        return 1;
    // The last good show stays as a copy, in case the new one can't be read
    const QByteArray saved = readFile(data.filePath("show.json"));
    if (!saved.isEmpty() && QJsonDocument::fromJson(saved).isObject())
        writeFile(data.filePath("show.before.json"), saved);
    QJSValue host = js.globalObject().property("ConsoleHost").property("createHost")
                        .call({js.newQObject(&outside), QString::fromUtf8(saved), seconds(), QString::fromUtf8(readFile(data.filePath("midi.json"))),
                               QString::fromUtf8(readFile(data.filePath("stagewire.json"))), QString::fromUtf8(readFile(data.filePath("timecode.json")))});
    if (!check(host, "start"))
        return 1;
    auto call = [&](const char *name, const QJSValueList &args) {
        const double from = seconds();
        const QJSValue result = host.property(name).callWithInstance(host, args);
        times.add(name, from);
        check(result, name);
        return result;
    };

    heard = [&] {
        const Midi::Arrived arrived = midi.take();
        for (size_t i = 0; i < arrived.size();)
        {
            // Everything from one device in a row goes in one call
            const QString name = arrived[i].first;
            QJSValue messages = js.newArray();
            for (quint32 n = 0; i < arrived.size() && arrived[i].first == name; i++, n++)
            {
                const Midi::Bytes &bytes = arrived[i].second;
                QJSValue message = js.newArray(uint(bytes.size()));
                for (size_t b = 0; b < bytes.size(); b++)
                    message.setProperty(quint32(b), int(bytes[b]));
                messages.setProperty(n, message);
            }
            call("midi", {name, messages, seconds()});
        }
        lights.show(call("frame", {seconds()}));
    };

    read = [&] { call("ltc", {sound.take(), seconds()}); };

    web.answered = [&](int id, int status, const QString &text, const QString &url) { call("web", {id, status, text, url, seconds()}); };
    web.heard = [&](const QString &what, const QString &text) { call("socket", {what, text, seconds()}); };

    // The screen: one page and one socket, for this computer only. Another web page that is open in the
    // browser could try to reach us too, so what it says it is has to be right.
    const QList<QByteArray> hosts = {QByteArray("127.0.0.1:") + options.value("port").toUtf8(), QByteArray("localhost:") + options.value("port").toUtf8()};
    QWebSocketServer sockets("StageWire Console", QWebSocketServer::NonSecureMode);
    QObject::connect(&sockets, &QWebSocketServer::originAuthenticationRequired, &app, [&](QWebSocketCorsAuthenticator *who) {
        who->setAllowed(who->origin().startsWith("http://") && hosts.contains(who->origin().mid(7).toUtf8()));
    });
    int last = 0;
    QObject::connect(&sockets, &QWebSocketServer::newConnection, &app, [&] {
        while (QWebSocket *socket = sockets.nextPendingConnection())
        {
            const int id = ++last;
            outside.screens[id] = socket;
            QObject::connect(socket, &QWebSocket::textMessageReceived, &app, [&, id](const QString &text) {
                call("message", {id, text, seconds()});
                lights.show(call("frame", {seconds()})); // at once, so a hand on a fader does not wait
            });
            QObject::connect(socket, &QWebSocket::disconnected, &app, [&, id, socket] {
                outside.screens.remove(id);
                call("closed", {id});
                socket->deleteLater();
            });
            call("opened", {id});
        }
    });
    QObject::connect(&server, &QTcpServer::newConnection, &app, [&] {
        while (QTcpSocket *socket = server.nextPendingConnection())
        {
            QObject::connect(socket, &QTcpSocket::disconnected, socket, &QObject::deleteLater);
            auto read = std::make_shared<QMetaObject::Connection>();
            *read = QObject::connect(socket, &QTcpSocket::readyRead, &app, [&, socket, read] {
                if (!socket->isOpen())
                    return;
                const QByteArray request = socket->peek(16384);
                if (!request.contains("\r\n\r\n"))
                    return request.size() < 16384 ? void() : socket->abort();
                QObject::disconnect(*read);
                QByteArray host;
                bool upgrade = false, ours = false;
                for (const QByteArray &line : request.split('\n'))
                {
                    if (line.toLower().startsWith("host:"))
                        host = line.mid(5).trimmed();
                    if (line.toLower().startsWith("upgrade:"))
                        upgrade = line.toLower().contains("websocket");
                    if (line.toLower().startsWith("x-console:"))
                        ours = true; // a web page can't send this header to us
                }
                if (upgrade && hosts.contains(host))
                {
                    sockets.handleConnection(socket);
                    emit socket->readyRead();
                    return;
                }
                if (ours && hosts.contains(host) && request.startsWith("POST /quit "))
                {
                    socket->write("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n");
                    socket->disconnectFromHost();
                    QTimer::singleShot(100, &app, &QCoreApplication::quit);
                    return;
                }
                const bool found = hosts.contains(host) && (request.startsWith("GET / ") || request.startsWith("GET /?"));
                socket->write(found ? "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\n" : "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain\r\n");
                const QByteArray body = found ? page : QByteArray("Not here");
                socket->write("X-Frame-Options: DENY\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: " + QByteArray::number(body.size()) + "\r\n\r\n");
                socket->write(body);
                socket->disconnectFromHost();
            });
        }
    });

    keepTime();
    stayAwake();
    QTimer frames;
    frames.setTimerType(Qt::PreciseTimer);
    QObject::connect(&frames, &QTimer::timeout, &app, [&] { lights.show(call("frame", {seconds()})); });
    frames.start(FRAME_MS);
    QTimer idle;
    QObject::connect(&idle, &QTimer::timeout, &app, [&] { call("idle", {seconds()}); });
    idle.start(1000);
    QObject::connect(&app, &QCoreApplication::aboutToQuit, &app, [&] { call("save", {}); });

    printf("StageWire Console is running. The screen is at %s\n", qPrintable(address));
    fflush(stdout);
    return app.exec();
}

#include "main.moc"
