// MIDI controllers, through RtMidi. It only finds them, opens them and passes bytes on: what a fader
// does is decided by the rules (app/src/engine/midi.js).

#pragma once

#include <QRegularExpression>
#include <QString>
#include <QStringList>
#include <algorithm>
#include <chrono>
#include <cstdio>
#include <functional>
#include <iostream>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <utility>
#include <vector>

#include "RtMidi.h"

#ifdef __APPLE__
#include <CoreMIDI/CoreMIDI.h>
void RtMidi_setCoreMidiClientSingleton(MIDIClientRef client); // in RtMidi, for a program that has its own
#endif

class Midi
{
public:
    using Bytes = std::vector<unsigned char>;
    using Arrived = std::vector<std::pair<QString, Bytes>>;

    /** `arrived` is called from another thread, once for everything that take() gives. With `pretend`
        there are no real devices: they and their messages come from the input, for the tests. */
    Midi(std::function<void()> arrived, bool pretend) : m_shared(std::make_shared<Shared>())
    {
        m_shared->arrived = std::move(arrived);
        m_shared->pretend = pretend;
        if (pretend)
            std::thread([shared = m_shared] { listen(shared); }).detach();
        else
            begin();
    }
    ~Midi()
    {
        m_open.clear(); // first, so nothing arrives any more
        std::lock_guard<std::mutex> lock(m_shared->mutex);
        m_shared->arrived = nullptr;
    }

    QStringList ports()
    {
        if (m_shared->pretend)
        {
            std::lock_guard<std::mutex> lock(m_shared->mutex);
            return m_shared->ports;
        }
        if (!m_in && m_tries > 0 && std::chrono::steady_clock::now() > m_again)
            begin();
        return m_in ? names(*m_in) : QStringList();
    }

    /** False when it can't be opened. On Windows that is because another program has it. */
    bool open(const QString &name, bool on)
    {
        m_open.erase(name);
        if (!on || m_shared->pretend)
            return true;
        if (!m_in)
            return false;
        Device device;
        try
        {
            const int in = names(*m_in).indexOf(name), out = names(*m_out).indexOf(name);
            if (in < 0)
                return false;
            device.from = std::make_unique<From>(From{name, m_shared});
            device.in = std::make_unique<RtMidiIn>(RtMidi::UNSPECIFIED, "StageWire Console");
            device.in->ignoreTypes(false, false, true); // timecode is among what it leaves out otherwise
            device.in->setCallback(&Midi::heard, device.from.get());
            device.in->openPort(in, "Controls");
            if (out >= 0) // some only send
            {
                device.out = std::make_unique<RtMidiOut>(RtMidi::UNSPECIFIED, "StageWire Console");
                // A device that was just unplugged is no reason to stop
                device.out->setErrorCallback([](RtMidiError::Type, const std::string &, void *) {});
                device.out->openPort(out, "Lights and motors");
            }
        }
        catch (const RtMidiError &)
        {
            return false;
        }
        m_open[name] = std::move(device);
        return true;
    }

    void send(const QString &name, const Bytes &bytes)
    {
        if (m_shared->pretend)
        {
            QString line = "MIDI " + name + ":";
            for (const unsigned char b : bytes)
                line += " " + QString::number(b);
            puts(qPrintable(line));
            fflush(stdout);
            return;
        }
        const auto device = m_open.find(name);
        if (device == m_open.end() || !device->second.out || !device->second.out->isPortOpen())
            return;
        try
        {
            device->second.out->sendMessage(&bytes);
        }
        catch (const RtMidiError &)
        {
        }
    }

    Arrived take()
    {
        std::lock_guard<std::mutex> lock(m_shared->mutex);
        return std::exchange(m_shared->waiting, {});
    }

private:
    /** The lights matter more than MIDI, so without it the program goes on, and tries again a few times. */
    void begin()
    {
        const auto from = std::chrono::steady_clock::now();
        m_tries--;
        try
        {
#ifdef __APPLE__
            // When the MIDI of the Mac doesn't answer, RtMidi throws where nobody can catch it and the program
            // stops. So the connection is made here, and RtMidi gets it when it is there.
            static MIDIClientRef client = 0;
            if (!client)
            {
                const OSStatus result = MIDIClientCreate(CFSTR("StageWire Console"), nullptr, nullptr, &client);
                if (result != noErr)
                {
                    client = 0;
                    throw RtMidiError("the Mac answers " + std::to_string(result), RtMidiError::DRIVER_ERROR);
                }
                RtMidi_setCoreMidiClientSingleton(client);
            }
#endif
            auto in = std::make_unique<RtMidiIn>(RtMidi::UNSPECIFIED, "StageWire Console");
            m_out = std::make_unique<RtMidiOut>(RtMidi::UNSPECIFIED, "StageWire Console");
            m_in = std::move(in);
        }
        catch (const RtMidiError &e)
        {
            fprintf(stderr, "no MIDI on this computer: %s\n", e.what());
        }
        // A try that takes long holds up the lights, so there is a longer time before the next one
        const auto now = std::chrono::steady_clock::now();
        m_again = now + std::max<std::chrono::steady_clock::duration>(std::chrono::seconds(5), (now - from) * 100);
    }

    struct Shared
    {
        std::mutex mutex;
        std::function<void()> arrived;
        Arrived waiting;
        bool pretend = false;
        QStringList ports;
        void add(const QString &name, const Bytes &bytes)
        {
            std::lock_guard<std::mutex> lock(mutex);
            waiting.emplace_back(name, bytes);
            if (waiting.size() == 1 && arrived)
                arrived();
        }
    };
    struct From
    {
        QString name;
        std::shared_ptr<Shared> shared;
    };
    struct Device // the port is closed before what its callback uses goes away
    {
        std::unique_ptr<From> from;
        std::unique_ptr<RtMidiIn> in;
        std::unique_ptr<RtMidiOut> out;
    };

    static void heard(double, Bytes *bytes, void *user)
    {
        const From *from = static_cast<From *>(user);
        // Of the long messages only the one that says where a tape stands
        const bool place = bytes->size() == 10 && (*bytes)[0] == 0xf0 && (*bytes)[1] == 0x7f && (*bytes)[3] == 1;
        if ((bytes->size() >= 2 && bytes->size() <= 3) || place)
            from->shared->add(from->name, *bytes);
    }

    /** The names of all ports, the same for the input and the output of a device. */
    static QStringList names(RtMidi &midi)
    {
        QStringList list;
        for (unsigned int i = 0; i < midi.getPortCount(); i++)
        {
            QString name = QString::fromStdString(midi.getPortName(i));
#ifdef Q_OS_LINUX
            static const QRegularExpression client("^[^:]*:"), number(" \\d+:\\d+$");
            name.remove(client).remove(number);
#elif defined(Q_OS_WIN)
            static const QRegularExpression second("^MIDI(IN|OUT)(\\d+) \\((.*)\\)$");
            name.replace(second, "\\3, port \\2");
#endif
            QString one = name;
            for (int n = 2; list.contains(one); n++) // two of the same kind
                one = QString("%1 (%2)").arg(name).arg(n);
            list << one;
        }
        return list;
    }

    /** Lines of a test: "+name" plugs one in, "-name" pulls it out, "name: 176 1 64" is what it sends. */
    static void listen(const std::shared_ptr<Shared> &shared)
    {
        std::string text;
        while (std::getline(std::cin, text))
        {
            const QString line = QString::fromStdString(text).trimmed();
            const int colon = line.lastIndexOf(':');
            if (line.startsWith('+') || line.startsWith('-'))
            {
                std::lock_guard<std::mutex> lock(shared->mutex);
                shared->ports.removeAll(line.mid(1));
                if (line.startsWith('+'))
                    shared->ports << line.mid(1);
            }
            else if (colon > 0)
            {
                Bytes bytes;
                for (const QString &b : line.mid(colon + 1).split(' ', Qt::SkipEmptyParts))
                    bytes.push_back(static_cast<unsigned char>(b.toInt()));
                shared->add(line.left(colon), bytes);
            }
        }
    }

    std::shared_ptr<Shared> m_shared;
    std::unique_ptr<RtMidiIn> m_in; // only when m_out is there too
    std::unique_ptr<RtMidiOut> m_out;
    int m_tries = 10;
    std::chrono::steady_clock::time_point m_again;
    std::map<QString, Device> m_open;
};
