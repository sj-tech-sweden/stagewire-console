// The console as a program on this computer. It runs the console's rules (app/dist/host.js) and sends
// the DMX they come up with through QLC+'s output plugins. The screen is a web page that it serves to
// this computer, and to other devices when someone switches that on. When the screen freezes or closes, the lights go on.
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
#include <QCryptographicHash>
#include <QDir>
#include <QFile>
#include <QJSEngine>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QMap>
#include <QMutex>
#include <QNetworkInterface>
#include <QRandomGenerator>
#include <QSaveFile>
#include <QSet>
#include <QStandardPaths>
#include <QSysInfo>
#include <QTcpServer>
#include <QTcpSocket>
#include <QTimer>
#include <QWebSocket>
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

#include "crash.h"
#include "doc.h"
#include "door.h"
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
    /** Whether the last try to write this file failed */
    bool failed(const QString &path)
    {
        std::lock_guard<std::mutex> lock(m_mutex);
        return m_failed.contains(path);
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
            bool written = writeFile(next.key(), next.mapped().first, next.mapped().second);
            // On Windows a file can't be replaced while something reads it, such as a virus scanner or a backup
            for (int i = 0; i < 5 && !written; i++)
            {
                std::this_thread::sleep_for(std::chrono::milliseconds(40 << i));
                written = writeFile(next.key(), next.mapped().first, next.mapped().second);
            }
            if (!written)
                fprintf(stderr, "could not save %s\n", qPrintable(next.key()));
            times.add("write", from);
            lock.lock();
            if (written)
                m_failed.remove(next.key());
            else
                m_failed.insert(next.key());
        }
    }

    std::mutex m_mutex;
    std::condition_variable m_wake;
    std::map<QString, std::pair<QByteArray, bool>> m_waiting;
    QSet<QString> m_failed;
    bool m_running = true;
    std::thread m_thread; // last, so that everything it uses is there when it starts
};

// Why the system did not send a packet, from the plugin that this thread is in right now (main fills it in)
static thread_local QString refused;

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

    /** New levels: [universe, ArrayBuffer, universe, ArrayBuffer, ...]. Anything else means that the rules failed: the last ones stay. */
    void show(const QJSValue &frame)
    {
        if (!frame.isArray())
            return;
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
        QMutexLocker locker(&m_mutex);
        const QJsonObject before = m_set;
        m_set = wanted;
        // reopen() finds the name of the network. One that is not there now keeps the name it had.
        const QJsonValue network = wanted["network"];
        if (!wanted.contains("networkName") && (network == before["network"] || network.toString() == m_using))
            m_set["networkName"] = before["networkName"];
        reopen();
        save();
    }

    QJsonObject status()
    {
        const QStringList there = addresses(); // slow on some computers, so the sender doesn't wait for it
        QMutexLocker locker(&m_mutex);
        // A network that comes or goes changes the numbers of the plugin's outputs
        if (there != m_addresses)
            reopen();
        QJsonObject out = m_set;
        if (!m_using.isEmpty())
            out["network"] = m_using;
        out["networks"] = m_networks;
        out["problem"] = m_problem.isEmpty() && m_stuckSince && seconds() - m_stuckSince > 1 ? stuck() : m_problem;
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
    // The plugins only mention it in the log when the system refuses a packet, and count on
    QString stuck() const
    {
#ifdef Q_OS_MACOS
        const QString hint = "Check the cable and the address. Then look in System Settings, Privacy & Security, Local Network: StageWire Console should be on. If it is on already, switch it off and on again.";
#else
        const QString hint = "Check the cable, the network and the address.";
#endif
        return QString("Nothing gets out to the lights (%1). %2").arg(m_why, hint);
    }

    void save()
    {
        m_saver->save(m_file, QJsonDocument(m_set).toJson());
    }

    // The address to send from. The one that was chosen, or else what the network with the same name has now: another
    // router gives the computer another address. One that Windows and Mac make up without a router (169.254) comes last.
    QString findNetwork()
    {
        const QString address = m_set["network"].toString(), name = m_set["networkName"].toString();
        QString found;
        for (const QJsonValue &one : m_networks)
        {
            const QString its = one["address"].toString();
            if (its == address)
            {
                if (one["name"].toString() != name)
                {
                    m_set["networkName"] = one["name"];
                    save();
                }
                return address;
            }
            if (!name.isEmpty() && one["name"].toString() == name && (found.isEmpty() || found.startsWith("169.254.")))
                found = its;
        }
        return found;
    }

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
        m_stuckSince = 0;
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

        const QString protocol = m_set["protocol"].toString(), target = m_set["target"].toString(), network = findNetwork();
        m_using = network;
        if (protocol != "sacn" && protocol != "artnet")
            return;
        QLCIOPlugin *plugin = m_plugins->plugin(protocol == "sacn" ? "E1.31" : "ArtNet");
        const int line = plugin && m_addresses.contains(network) ? plugin->outputs().indexOf(network) : -1;
        if (line < 0)
        {
            const QString chosen = m_set["network"].toString(), name = m_set["networkName"].toString();
            m_problem = plugin ? QString("The network %1 is not there").arg(name.isEmpty() ? chosen : name + ", " + chosen) : QString("The output plugin is missing");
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
        fprintf(stderr, "sending %s on %s to %s: %d universes\n", qPrintable(protocol), qPrintable(network), target.isEmpty() ? "everyone" : qPrintable(target), int(m_patches.size()));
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
                    const bool sends = repeat || m_sent.value(patch.first) != now;
                    refused.clear();
                    patch.second->dump(quint32(patch.first - 1), now, sends);
                    m_sent[patch.first] = now;
                    if (!refused.isEmpty())
                    {
                        m_why = refused;
                        if (!m_stuckSince)
                            m_stuckSince = seconds();
                    }
                    else if (sends)
                        m_stuckSince = 0;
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
    QString m_using; // the address of the network that is used now, empty when it is not there
    QMutex m_mutex;
    QMap<int, QByteArray> m_levels, m_sent;
    std::map<int, std::unique_ptr<OutputPatch>> m_patches;
    QStringList m_addresses;
    QJsonArray m_networks;
    QString m_problem;
    int m_count = 0, m_rate = 0;
    double m_countedAt = 0;
    double m_stuckSince = 0; // from when on no packet got out, or 0
    QString m_why;
    std::atomic<bool> m_running{true};
    std::thread m_thread;
};

// How long a message from this screen can be
static void limit(QWebSocket *socket, quint64 bytes)
{
    socket->setMaxAllowedIncomingFrameSize(bytes);
    socket->setMaxAllowedIncomingMessageSize(bytes);
}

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
        QJsonObject status = m_lights->status();
        status["unsaved"] = unsaved();
        return QJsonDocument(status).toJson(QJsonDocument::Compact);
    }
    // The number of digest.js
    Q_INVOKABLE double digest(const QString &text)
    {
        quint32 sum = 2166136261u;
        for (const QChar c : text)
            sum = (sum ^ c.unicode()) * 16777619u;
        return sum;
    }
    // What plays, for when the program stops by accident. Nothing when it is closed as it should be
    Q_INVOKABLE void savePlaying(const QString &playing)
    {
        m_saver->save(m_data.filePath("playing.json"), playing.toUtf8());
    }
    // Shows that made place for another one. The rules check the names
    Q_INVOKABLE QString earlierShows()
    {
        return QJsonDocument(QJsonArray::fromStringList(QDir(m_data.filePath("earlier")).entryList({"*.json"}, QDir::Files))).toJson(QJsonDocument::Compact);
    }
    Q_INVOKABLE void keepShow(const QString &file, const QString &show)
    {
        m_data.mkpath("earlier");
        m_saver->save(m_data.filePath("earlier/" + file), show.toUtf8());
    }
    Q_INVOKABLE QString earlierShow(const QString &file)
    {
        return QString::fromUtf8(readFile(m_data.filePath("earlier/" + file)));
    }
    Q_INVOKABLE void dropShow(const QString &file)
    {
        QFile::remove(m_data.filePath("earlier/" + file));
    }
    /** The show on the disk is not the last one, because writing it failed */
    bool unsaved()
    {
        return m_saver->failed(m_data.filePath("show.json"));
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

    // Other devices
    std::function<QString(const QString &)> open;
    Q_INVOKABLE QString listen(const QString &address)
    {
        return open(address);
    }
    Q_INVOKABLE void close(int screen)
    {
        // Not at once: we may be in the middle of a message from it
        if (QWebSocket *socket = screens.value(screen))
            QMetaObject::invokeMethod(socket, [socket] {
                socket->close(); // what was said is still sent
                QTimer::singleShot(1000, socket, &QWebSocket::abort); // a device that is gone never answers
            }, Qt::QueuedConnection);
    }
    Q_INVOKABLE void trust(int screen)
    {
        if (QWebSocket *socket = screens.value(screen))
            limit(socket, 64 << 20);
    }
    Q_INVOKABLE QString random()
    {
        quint32 words[8];
        QRandomGenerator::system()->fillRange(words);
        return QByteArray(reinterpret_cast<const char *>(words), sizeof words).toHex();
    }
    Q_INVOKABLE QString hash(const QString &text)
    {
        return QCryptographicHash::hash(text.toUtf8(), QCryptographicHash::Sha256).toHex();
    }
    Q_INVOKABLE void saveFixtures(const QString &fixtures)
    {
        m_saver->save(m_data.filePath("fixtures.json"), fixtures.toUtf8());
    }
    Q_INVOKABLE void saveRemote(const QString &settings)
    {
        m_saver->save(m_data.filePath("remote.json"), settings.toUtf8(), true);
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
    sayWhenItBreaks();
    // Qt 6.8 and later clean up JavaScript's memory in small steps, and with 6.10.2 that breaks after a few hundred
    // commands: something still in use is thrown away. In one go it works. Before the first QJSEngine is made.
    qputenv("QV4_GC_TIMELIMIT", "0");
    QCoreApplication app(argc, argv);
    app.setApplicationName("StageWire Console");
#ifdef Q_OS_MACOS
    app.addLibraryPath(app.applicationDirPath() + "/../PlugIns"); // where Qt finds its secure connections (package.py)
#endif
    qInstallMessageHandler([](QtMsgType type, const QMessageLogContext &, const QString &text) {
        // QLC+ only mentions a packet that could not be sent. The same reason once is enough.
        static QMutex mutex;
        static QString last;
        if ((type == QtDebugMsg && text.startsWith("Errmsg:")) || text.startsWith("[ArtNet] Unable to send"))
        {
            refused = text.section('"', -2, -2); // the reason is what stands between the last quotes
            if (refused.isEmpty())
                refused = "no reason given";
            QMutexLocker locker(&mutex);
            if (text != std::exchange(last, text))
                fprintf(stderr, "a packet to the lights was not sent. %s\n", qPrintable(text));
        }
        else if (type >= QtWarningMsg && !text.contains("contain an I/O plugin"))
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
    QByteArray guestPage = page;
    page.replace("<head>", "<head><meta name=\"console-engine\" content=\"here\">"); // tells the page that we are here
    guestPage.replace("<head>", "<head><meta name=\"console-engine\" content=\"outside\">"); // and that it is on another device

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
    const QByteArray saved = readFile(data.filePath("show.json"));
    QJSValue host = js.globalObject().property("ConsoleHost").property("createHost")
                        .call({js.newQObject(&outside), QString::fromUtf8(saved), seconds(), QString::fromUtf8(readFile(data.filePath("midi.json"))),
                               QString::fromUtf8(readFile(data.filePath("stagewire.json"))), QString::fromUtf8(readFile(data.filePath("timecode.json"))),
                               QString::fromUtf8(readFile(data.filePath("remote.json"))), QString::fromUtf8(readFile(data.filePath("fixtures.json"))),
                               QString::fromUtf8(readFile(data.filePath("show.before.json"))),
                               QString::fromUtf8(readFile(data.filePath("playing.json")))});
    if (!check(host, "start"))
        return 1;
    // The last good show stays as a copy, in case the next one can't be read. One that can't is kept too, for someone to look at.
    if (!saved.isEmpty())
        writeFile(data.filePath(host.property("damaged").toBool() ? "show.damaged.json" : "show.before.json"), saved);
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

    // The screen: one page and one socket. Another web page that is open in the browser could try to reach us too,
    // so what it says it is has to be right.
    const QByteArray port = options.value("port").toUtf8();
    int last = 0;
    Door here(&app, page, {"127.0.0.1:" + port, "localhost:" + port}, false);
    std::unique_ptr<Door> outdoors; // for other devices, when someone switched that on. The rules decide who gets in.
    // At once, so a hand on a fader does not wait, and one time for all that came in together
    bool toShow = false;
    auto showSoon = [&] {
        if (toShow)
            return;
        toShow = true;
        QTimer::singleShot(0, &app, [&] {
            toShow = false;
            lights.show(call("frame", {seconds()}));
        });
    };
    auto arrive = [&](QWebSocket *socket, bool outside_) {
        const int id = ++last;
        outside.screens[id] = socket;
        if (outside_) // until we know who it is it has nothing long to say
            limit(socket, 4096);
        QObject::connect(socket, &QWebSocket::textMessageReceived, &app, [&, id](const QString &text) {
            call("message", {id, text, seconds()});
            showSoon();
        });
        QObject::connect(socket, &QWebSocket::disconnected, &app, [&, id, socket] {
            outside.screens.remove(id);
            call("closed", {id, seconds()});
            socket->deleteLater();
        });
        call("opened", {id, seconds(), outside_});
    };
    here.arrived = arrive;
    here.quit = [&] { QTimer::singleShot(100, &app, &QCoreApplication::quit); };
    here.unsaved = [&] { return outside.unsaved(); };
    here.listen(&server);

    outside.open = [&](const QString &address) -> QString {
        outdoors.reset();
        if (address.isEmpty())
            return {};
        auto door = std::make_unique<Door>(&app, guestPage, QList<QByteArray>{address.toUtf8() + ":" + port}, true);
        door->arrived = arrive;
        QTcpServer *out = new QTcpServer(door.get());
        if (!out->listen(QHostAddress(address), port.toUShort()))
            return QString("Other devices can't get in on %1: %2").arg(address, out->errorString());
        door->listen(out);
        outdoors = std::move(door);
        return {};
    };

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
