// Does an MA-style layer of our own still work when a MIDI fader controller comes in through QLC+?
// A fake motor-fader plugin moves "Fader 1" of QLC+'s own X-Touch Compact profile. The fader has to
// reach our executor, and only there, and our levels have to reach the motors.
//
//   fader_test <qlcplus checkout> <folder with the fake fader plugin>

#include <QCoreApplication>
#include <QDir>
#include <QElapsedTimer>
#include <QThread>
#include <algorithm>
#include <cstdio>
#include <functional>

#ifdef Q_OS_WIN
#define NOMINMAX
#include <windows.h>
#include <mmsystem.h>
#endif

#include "doc.h"
#include "fadechannel.h"
#include "fixture.h"
#include "genericfader.h"
#include "inputoutputmap.h"
#include "inputpatch.h"
#include "ioplugincache.h"
#include "mastertimer.h"
#include "qlcfixturedef.h"
#include "qlcfixturedefcache.h"
#include "qlcinputchannel.h"
#include "qlcinputprofile.h"
#include "qlcioplugin.h"
#include "scene.h"
#include "universe.h"

struct Value { quint32 fixture; quint32 channel; uchar value; };

// Our own layer: one stack level of values, latest-wins on every channel, dimmers included.
class Layer
{
public:
    Layer(Doc *doc, Universe::FaderPriority priority) : m_doc(doc), m_priority(priority) {}
    ~Layer() { release(); }

    /** Set values, at once or fading from the values given in $from (same order). */
    void set(const QList<Value> &values, const QList<Value> &from = {}, uint fadeMs = 0)
    {
        for (int i = 0; i < values.count(); i++)
        {
            const Value &v = values[i];
            const uchar begin = fadeMs ? from[i].value : v.value;
            FadeChannel fc(m_doc, v.fixture, v.channel);
            fc.addFlag(FadeChannel::Flashing | FadeChannel::ForceLTP);
            fc.setStart(quint32(begin));
            fc.setCurrent(quint32(begin));
            fc.setTarget(quint32(v.value));
            fc.setFadeTime(fadeMs);
            fader(fc.universe())->replace(fc);
        }
    }

    void release()
    {
        for (auto it = m_faders.begin(); it != m_faders.end(); ++it)
            m_doc->inputOutputMap()->universe(it.key())->dismissFader(it.value());
        m_faders.clear();
    }

private:
    QSharedPointer<GenericFader> fader(quint32 universe)
    {
        if (!m_faders.contains(universe))
            m_faders[universe] = m_doc->inputOutputMap()->universe(universe)->requestFader(m_priority);
        return m_faders[universe];
    }

    Doc *m_doc;
    Universe::FaderPriority m_priority;
    QMap<quint32, QSharedPointer<GenericFader>> m_faders;
};

// An executor of ours: a look, and a level that scales the dimmer only.
struct Executor
{
    Layer layer;
    QList<Value> look;
    uchar level;

    void apply()
    {
        QList<Value> out = look;
        for (Value &v : out)
            if (v.channel == 0)
                v.value = uchar((v.value * level + 127) / 255);
        layer.set(out);
    }
};

static QByteArray sent;
static int failed = 0;

// Signals of the engine have to be connected by name: on Windows the address of a signal is another
// one inside the engine's DLL than here, so Qt would not find it.
class Listener : public QObject
{
    Q_OBJECT
public:
    std::function<void(quint32, uchar)> moved;

public slots:
    void written(quint32 universe, const QByteArray &data) { if (universe == 0) sent = data; }
    void input(quint32 universe, quint32 channel, uchar value) { if (universe == 1 && moved) moved(channel, value); }
};

static void wait(int ms)
{
    QElapsedTimer t;
    t.start();
    while (t.elapsed() < ms)
        QCoreApplication::processEvents(QEventLoop::AllEvents, 2);
}

static QList<int> par()
{
    QList<int> out;
    for (int i = 0; i < 4; i++)
        out << (sent.size() > i ? uchar(sent[i]) : 0);
    return out;
}

static void expect(const char *what, QList<int> got, QList<int> wanted)
{
    const bool ok = got == wanted;
    failed += !ok;
    printf("%s  %s: got", ok ? "PASS" : "FAIL", what);
    for (int v : got) printf(" %d", v);
    printf(", expected");
    for (int v : wanted) printf(" %d", v);
    printf("\n");
}

int main(int argc, char **argv)
{
    QCoreApplication app(argc, argv);
#ifdef Q_OS_WIN
    // Windows times in steps of 16 ms unless a program asks for better. QLC+ asks for 20 ms.
    timeBeginPeriod(1);
#endif
    if (argc < 3)
        return fprintf(stderr, "usage: fader_test <qlcplus> <plugin folder>\n"), 2;
    const QString source = argv[1];

    Doc *doc = new Doc(&app, 2); // universe 1 lights, universe 2 only carries the faders
    InputOutputMap *io = doc->inputOutputMap();
    doc->fixtureDefCache()->loadMap(QDir(source + "/resources/fixtures"));
    doc->ioPluginCache()->load(QDir(argv[2]));
    io->loadProfiles(QDir(source + "/resources/inputprofiles"));
    QLCIOPlugin *faders = doc->ioPluginCache()->plugin("FakeFader");
    QLCInputProfile *profile = io->profile("Behringer X-Touch Compact");
    QLCFixtureDef *def = doc->fixtureDefCache()->fixtureDef("Chauvet", "COLORdash Par-Quad 7");
    if (!faders || !profile || !def)
        return fprintf(stderr, "missing: plugin %d, profile %d, fixture %d\n", !faders, !profile, !def), 1;
    int fader1 = -1;
    for (auto it = profile->channels().constBegin(); it != profile->channels().constEnd(); ++it)
        if (it.value()->name() == "Fader 1A")
            fader1 = int(it.key());
    if (fader1 < 0 || !io->setInputPatch(1, "FakeFader", "", "", 0, profile->name())
        || !io->setOutputPatch(1, "FakeFader", "", "", 0, true))
        return fprintf(stderr, "could not patch the fader (channel %d)\n", fader1), 1;
    printf("QLC+ profile: %s, Fader 1A is input channel %d\n", qPrintable(profile->name()), fader1);

    Fixture *f = new Fixture(doc);
    f->setFixtureDefinition(def, def->mode("6-channel"));
    f->setUniverse(0);
    f->setAddress(0);
    doc->addFixture(f);
    const quint32 id = f->id();
    auto look = [&](int dimmer, int r, int g, int b) {
        return QList<Value>{{id, 0, uchar(dimmer)}, {id, 1, uchar(r)}, {id, 2, uchar(g)}, {id, 3, uchar(b)}};
    };
    auto motor = [&] { return QList<int>{faders->property("motors").toMap().value(QString::number(fader1), -1).toInt()}; };
    auto move = [&](int value) { QMetaObject::invokeMethod(faders, "move", Q_ARG(int, fader1), Q_ARG(int, value)); };
    Listener listener;
    if (!QObject::connect(io, SIGNAL(universeWritten(quint32,QByteArray)), &listener, SLOT(written(quint32,QByteArray)))
        || !QObject::connect(io, SIGNAL(inputValueChanged(quint32,quint32,uchar,QString)), &listener, SLOT(input(quint32,quint32,uchar))))
        return fprintf(stderr, "could not connect to the engine\n"), 1;
    io->startUniverses();
    doc->masterTimer()->start();

    // 1. QLC+ alone: a running scene, nobody of ours listening
    Scene *scene = new Scene(doc);
    for (const Value &v : look(200, 0, 255, 0))
        scene->setValue(v.fixture, v.channel, v.value);
    doc->addFunction(scene);
    scene->start(doc->masterTimer(), FunctionParent::master());
    wait(300);
    move(40);
    wait(300);
    expect("QLC+ itself does nothing with the fader", par(), {200, 0, 255, 0});

    // 2. Our two executor pages, both on Fader 1
    Executor red{Layer(doc, Universe::Override), look(200, 255, 0, 0), 255};
    Executor blue{Layer(doc, Universe::Override), look(100, 0, 0, 255), 64};
    Executor *page = &red;
    QElapsedTimer moved;
    listener.moved = [&](quint32 channel, uchar value) {
        if (int(channel) != fader1)
            return;
        page->level = value;
        page->apply();
    };
    auto turnTo = [&](Executor *next) {
        page = next;
        io->sendFeedBack(1, quint32(fader1), next->level, QVariant());
    };
    red.apply();
    turnTo(&red);
    wait(200);
    expect("our executor over the QLC+ scene", par(), {200, 255, 0, 0});
    expect("motor goes to our level", motor(), {255});
    move(128);
    wait(200);
    expect("fader at half dims, colour stays", par(), {100, 255, 0, 0});
    move(0);
    wait(200);
    expect("fader at zero", par(), {0, 255, 0, 0});
    move(255);
    wait(200);

    // 3. Page change: the motor moves, the light does not
    turnTo(&blue);
    wait(200);
    expect("page 2: motor moves to that executor's level", motor(), {64});
    expect("page 2: light unchanged by the page change", par(), {200, 255, 0, 0});
    turnTo(&red);
    wait(100);
    expect("back on page 1: motor returns", motor(), {255});

    // 4. The programmer holds while the fader moves underneath
    Layer programmer(doc, Universe::Flashing);
    programmer.set(look(50, 0, 255, 255));
    wait(100);
    move(128);
    wait(200);
    expect("programmer holds while the fader moves", par(), {50, 0, 255, 255});
    programmer.release();
    wait(200);
    expect("released: the fader's new level is there", par(), {100, 255, 0, 0});

    // 5. From hand to output, 40 moves
    double total = 0, worst = 0;
    for (int i = 0; i < 40; i++)
    {
        const int level = i % 2 ? 255 : 51, wanted = i % 2 ? 200 : 40;
        wait(7 + i % 20);
        moved.start();
        move(level);
        while (par()[0] != wanted && moved.elapsed() < 500)
            QCoreApplication::processEvents(QEventLoop::AllEvents, 1);
        const double ms = moved.nsecsElapsed() / 1e6;
        total += ms;
        worst = qMax(worst, ms);
    }
    // A computer that can't keep a plain 20 ms wait (GitHub's virtual Macs) says nothing about the engine's timing.
    QList<double> waits;
    for (int i = 0; i < 50; i++)
    {
        moved.start();
        QThread::msleep(20);
        waits << moved.nsecsElapsed() / 1e6;
    }
    std::sort(waits.begin(), waits.end());
    const bool judged = waits[25] < 30;
    failed += judged && worst >= 60;
    printf("%s  fader to output: average %.0f ms, slowest %.0f ms\n", !judged ? "NOTE" : worst < 60 ? "PASS" : "FAIL",
           total / 40, worst);
    if (!judged)
        printf("NOTE  timing is not judged: a plain wait of 20 ms takes %.0f ms on this computer\n", waits[25]);

    red.layer.release();
    blue.layer.release();
    printf(failed ? "%d checks failed\n" : "all checks passed\n", failed);
    fflush(stdout);
    _Exit(failed ? 1 : 0); // QLC+'s Doc is not torn down, as in engine_test
}

#include "main.moc"
