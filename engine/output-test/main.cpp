// Can QLC+'s engine carry an MA-style console? Drives 20 fixtures on four universes over sACN
// and prints one JSON line per step with a monotonic time. check.py listens on the network and
// judges what really came out.
//
//   output_test <qlcplus checkout> <folder with the E1.31 plugin> <local IPv4> [soak seconds] [unicast]

#include <QCoreApplication>
#include <QDir>
#include <QTimer>
#include <chrono>
#include <cstdio>
#include <functional>
#include <vector>

#ifdef Q_OS_WIN
#define NOMINMAX
#include <windows.h>
#include <mmsystem.h>
#endif

#include "doc.h"
#include "efx.h"
#include "efxfixture.h"
#include "fadechannel.h"
#include "fixture.h"
#include "genericfader.h"
#include "inputoutputmap.h"
#include "ioplugincache.h"
#include "mastertimer.h"
#include "outputpatch.h"
#include "qlcfixturedef.h"
#include "qlcfixturedefcache.h"
#include "qlcfixturemode.h"
#include "qlcioplugin.h"
#include "qlcpalette.h"
#include "scene.h"
#include "universe.h"

static const int UNIVERSES = 4;

static double now()
{
    return std::chrono::duration<double>(std::chrono::steady_clock::now().time_since_epoch()).count();
}

static void mark(const char *step)
{
    printf("{\"t\": %.4f, \"step\": \"%s\"}\n", now(), step);
    fflush(stdout);
}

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

int main(int argc, char **argv)
{
    QCoreApplication app(argc, argv);
#ifdef Q_OS_WIN
    // Windows times in steps of 16 ms unless a program asks for better. QLC+ asks for 20 ms.
    timeBeginPeriod(1);
#endif
    qInstallMessageHandler([](QtMsgType type, const QMessageLogContext &, const QString &text) {
        if (type >= QtWarningMsg)
            fprintf(stderr, "%s\n", qPrintable(text));
    });
    if (argc < 4)
    {
        fprintf(stderr, "usage: output_test <qlcplus> <plugin folder> <local IPv4> [soak seconds] [unicast]\n");
        return 2;
    }
    const QString source = argv[1], ip = argv[3];
    const int soak = argc > 4 ? atoi(argv[4]) : 20;
    const bool unicast = argc > 5 && QString(argv[5]) == "unicast";

    Doc *doc = new Doc(&app, UNIVERSES);
    doc->fixtureDefCache()->loadMap(QDir(source + "/resources/fixtures"));
    QLCFixtureDef *parDef = doc->fixtureDefCache()->fixtureDef("Chauvet", "COLORdash Par-Quad 7");
    QLCFixtureDef *headDef = doc->fixtureDefCache()->fixtureDef("Chauvet", "Rogue R2 Spot");
    if (!parDef || !headDef)
        return fprintf(stderr, "fixture definitions not found\n"), 1;

    // Per universe: 3 pars (6 channels) at 1, 7, 13 and 2 moving heads (18 channels) at 101, 119.
    QList<quint32> pars, heads;
    auto add = [&](QLCFixtureDef *def, const char *mode, int universe, int address, QList<quint32> &list) {
        Fixture *f = new Fixture(doc);
        f->setFixtureDefinition(def, def->mode(mode));
        f->setUniverse(universe);
        f->setAddress(address);
        doc->addFixture(f);
        list << f->id();
    };
    for (int u = 0; u < UNIVERSES; u++)
    {
        for (int i = 0; i < 3; i++)
            add(parDef, "6-channel", u, i * 6, pars);
        for (int i = 0; i < 2; i++)
            add(headDef, "18 Channel", u, 100 + i * 18, heads);
    }

    // Output: QLC+'s own E1.31 plugin. Multicast, or unicast to this computer itself, because QLC+
    // turns multicast loopback off.
    doc->ioPluginCache()->load(QDir(argv[2]));
    QLCIOPlugin *e131 = doc->ioPluginCache()->plugin("E1.31");
    const int line = e131 ? e131->outputs().indexOf(ip) : -1;
    if (line < 0)
        return fprintf(stderr, "no E1.31 output on %s\n", argv[3]), 1;
    for (int u = 0; u < UNIVERSES; u++)
    {
        if (!doc->inputOutputMap()->setOutputPatch(u, "E1.31", QString(), ip, line))
            return fprintf(stderr, "could not patch universe %d\n", u + 1), 1;
        if (unicast)
        {
            OutputPatch *patch = doc->inputOutputMap()->outputPatch(u);
            patch->setPluginParameter("multicast", false);
            patch->setPluginParameter("ucastIP", ip);
        }
    }

    enum { Dim, Red, Green, Blue };                        // par
    enum { Pan, PanFine, Tilt, TiltFine, Speed, HeadDim };  // head

    auto scene = [&](std::function<void(Scene *)> fill, uint fade) {
        Scene *s = new Scene(doc);
        for (quint32 f : pars + heads)
            s->addFixture(f);
        fill(s);
        s->setFadeInSpeed(fade);
        doc->addFunction(s);
        return s;
    };
    Scene *redCue = scene([&](Scene *s) {
        for (quint32 f : pars) { s->setValue(f, Dim, 200); s->setValue(f, Red, 255); }
    }, 1000);
    Scene *blueCue = scene([&](Scene *s) {
        for (quint32 f : pars) { s->setValue(f, Dim, 100); s->setValue(f, Blue, 255); }
    }, 0);
    Scene *headCue = scene([&](Scene *s) {
        for (quint32 f : heads) { s->setValue(f, Pan, 100); s->setValue(f, Tilt, 60); s->setValue(f, HeadDim, 180); }
    }, 0);

    // A palette used by a scene, to see if a running cue follows a change to it.
    QLCPalette *palette = new QLCPalette(QLCPalette::Dimmer);
    palette->setValue(90);
    doc->addPalette(palette);
    Scene *paletteCue = scene([&](Scene *s) {
        for (quint32 f : heads) s->removeFixture(f);
        s->addPalette(palette->id());
    }, 0);

    EFX *circle = new EFX(doc);
    for (quint32 f : heads)
        circle->addFixture(f);
    circle->setAlgorithm(EFX::Circle);
    circle->setIsRelative(true);
    circle->setWidth(40);
    circle->setHeight(40);
    circle->setDuration(2000);
    doc->addFunction(circle);

    MasterTimer *timer = doc->masterTimer();
    const FunctionParent us = FunctionParent::master();
    doc->inputOutputMap()->startUniverses();
    timer->start();

    // Default positions for the heads on universes 1 to 3. Universe 4 has none, on purpose.
    Layer base(doc, Universe::Auto);
    Layer red(doc, Universe::Auto), blue(doc, Universe::Auto), programmer(doc, Universe::SimpleDesk);
    QList<Value> defaults;
    for (int i = 0; i < heads.count() - 2; i++)
        defaults << Value{heads[i], Pan, 127} << Value{heads[i], Tilt, 127};
    base.set(defaults);

    QList<Value> redLook, blueLook, override_, headOverride;
    for (quint32 f : pars)
    {
        redLook << Value{f, Dim, 200} << Value{f, Red, 255} << Value{f, Green, 0} << Value{f, Blue, 0};
        blueLook << Value{f, Dim, 100} << Value{f, Red, 0} << Value{f, Green, 0} << Value{f, Blue, 255};
        override_ << Value{f, Dim, 40} << Value{f, Red, 0} << Value{f, Green, 255} << Value{f, Blue, 0};
    }
    for (quint32 f : heads)
        headOverride << Value{f, Pan, 200} << Value{f, Tilt, 30};

    int level = -1;
    // Each step starts the wait for the next one, so that they can't pile up when the computer stalls
    struct Step { int ms; const char *name; std::function<void()> action; };
    std::vector<Step> steps;
    auto step = [&](double seconds, const char *name, std::function<void()> action) {
        steps.push_back({int(seconds * 1000), name, action});
    };
    std::function<void(size_t)> take = [&](size_t i) {
        if (i == steps.size())
        {
            timer->stop();
            app.quit();
            return;
        }
        mark(steps[i].name);
        steps[i].action();
        QTimer::singleShot(steps[i].ms, Qt::PreciseTimer, &app, [&, i] { take(i + 1); });
    };

    step(1, "idle", [&] {});
    // QLC+'s own scenes and flash
    step(2, "scene_red_fade", [&] { redCue->start(timer, us); });
    step(1, "programmer_over_scene", [&] { programmer.set(override_); });
    step(1, "scene_blue_under_programmer", [&] { blueCue->start(timer, us); });
    step(1, "programmer_released", [&] { programmer.release(); });
    step(1, "scene_red_stopped", [&] { redCue->stop(us); });
    step(1, "executor_half", [&] { level = blueCue->requestAttributeOverride(Function::Intensity, 0.5); });
    step(1, "scenes_stopped", [&] { blueCue->releaseAttributeOverride(level); blueCue->stop(us); });
    // Our own layers on the same engine
    step(1, "layer_red", [&] { red.set(redLook); });
    step(1, "layer_blue_over_red", [&] { blue.set(blueLook); });
    step(1, "layer_blue_released", [&] { blue.release(); });
    step(1.5, "layer_fade_to_blue", [&] { blue.set(blueLook, redLook, 1000); });
    step(1, "layer_blue_released_again", [&] { blue.release(); });
    step(1, "layers_released", [&] { red.release(); });
    // Palette change under a running cue
    step(1, "palette_cue", [&] { paletteCue->start(timer, us); });
    step(1, "palette_changed", [&] { palette->setValue(220); });
    step(1, "palette_cue_restart", [&] { paletteCue->stop(us); });
    step(1, "palette_cue_again", [&] { paletteCue->start(timer, us); });
    step(1, "palette_stopped", [&] { paletteCue->stop(us); });
    // Moving heads: cue, relative effect on top, programmer on top of both, back again
    step(1, "head_cue", [&] { headCue->start(timer, us); });
    step(4, "effect_on", [&] { circle->start(timer, us); });
    step(3, "effect_faster", [&] { circle->setDuration(1000); });
    step(1, "programmer_over_effect", [&] { programmer.set(headOverride); });
    step(2, "programmer_released_effect", [&] { programmer.release(); });
    step(1, "effect_off", [&] { circle->stop(us); });
    step(1, "head_cue_off", [&] { headCue->stop(us); });
    // Everything at once, for frame timing
    step(soak, "soak", [&] { red.set(redLook); headCue->start(timer, us); circle->start(timer, us); });
    step(0.5, "end", [&] {
        circle->stop(us); headCue->stop(us); red.release(); base.release();
    });
    QTimer::singleShot(500, &app, [&] { take(0); });

    const int code = app.exec();
    mark("exit");
    fflush(stdout);
    _Exit(code);
}
