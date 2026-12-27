// Stands in for the X-Touch Compact: a QLC+ I/O plugin with one input and one feedback line.
// "move" is a hand on a fader. Levels sent back to it (motor positions) are kept in "motors".
#include "qlcioplugin.h"

class FakeFader : public QLCIOPlugin
{
    Q_OBJECT
    Q_INTERFACES(QLCIOPlugin)
    Q_PLUGIN_METADATA(IID QLCIOPlugin_iid)
public:
    void init() override {}
    QString name() const override { return "FakeFader"; }
    int capabilities() const override { return Input | Feedback | Output; }
    QString pluginInfo() const override { return QString(); }
    QStringList inputs() override { return {"faders"}; }
    QStringList outputs() override { return {"faders"}; }
    bool openInput(quint32 input, quint32 universe) override { addToMap(universe, input, Input); return true; }
    bool openOutput(quint32 output, quint32 universe) override { addToMap(universe, output, Output); return true; }
    void sendFeedBack(quint32, quint32, quint32 channel, uchar value, const QVariant &) override
    {
        QVariantMap motors = property("motors").toMap();
        motors[QString::number(channel)] = value;
        setProperty("motors", motors);
    }
    Q_INVOKABLE void move(int channel, int value) { emit valueChanged(UINT_MAX, 0, channel, uchar(value), QString()); }
};
#include "fakefader.moc"
