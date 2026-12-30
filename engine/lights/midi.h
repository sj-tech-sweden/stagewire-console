// MIDI controllers, through RtMidi. It only finds them, opens them and passes bytes on: what a fader
// does is decided by the rules (app/src/engine/midi.js). All of it has a thread of its own, because the
// MIDI of a computer can take seconds to answer.

#pragma once

#include <algorithm>
#include <chrono>
#include <condition_variable>
#include <cstdio>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <regex>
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
    using Names = std::vector<std::string>;

    // These are called from other threads
    struct Told
    {
        std::function<void(const std::string &name, const Bytes &bytes)> heard;
        std::function<void(const Names &names)> ports;                   // other devices are there now
        std::function<void(const std::string &name, bool open)> opened;  // whether it could be opened
        std::function<void(const std::string &name, const Bytes &)> sent; // only what is pretended
    };

    /** With `pretend` there are no real devices: a test plugs them in and plays them. */
    Midi(Told told, bool pretend) : m_told(std::move(told)), m_pretend(pretend)
    {
        m_thread = std::thread([this] { work(); });
    }
    ~Midi()
    {
        {
            std::lock_guard<std::mutex> lock(m_mutex);
            m_running = false;
        }
        m_wake.notify_all();
        m_thread.join();
    }

    void open(const std::string &name, bool on)
    {
        todo([=] { m_told.opened(name, openNow(name, on) && on); });
    }
    void send(const std::string &name, const Bytes &bytes)
    {
        todo([=] { sendNow(name, bytes); });
    }
    /** For tests: "+name" plugs one in, "-name" pulls it out, "name: 176 1 64" is what it sends. */
    void pretend(const std::string &line)
    {
        todo([=] {
            const size_t colon = line.rfind(':');
            if (line[0] == '+' || line[0] == '-')
            {
                const std::string name = line.substr(1);
                m_pretended.erase(std::remove(m_pretended.begin(), m_pretended.end(), name), m_pretended.end());
                if (line[0] == '+')
                    m_pretended.push_back(name);
                look();
            }
            else if (colon != std::string::npos)
            {
                Bytes bytes;
                for (const char *at = line.c_str() + colon + 1; *at;)
                {
                    char *end;
                    bytes.push_back(static_cast<unsigned char>(strtol(at, &end, 10)));
                    if (end == at)
                    {
                        bytes.pop_back();
                        break;
                    }
                    at = end;
                }
                m_told.heard(line.substr(0, colon), bytes);
            }
        });
    }

private:
    using Clock = std::chrono::steady_clock;

    void todo(std::function<void()> job)
    {
        {
            std::lock_guard<std::mutex> lock(m_mutex);
            if (m_jobs.size() > 10000) // a device that takes nothing any more
                return;
            m_jobs.push_back(std::move(job));
        }
        m_wake.notify_all();
    }

    void work()
    {
        if (!m_pretend)
            begin();
        look();
        auto next = Clock::now() + std::chrono::seconds(1);
        std::unique_lock<std::mutex> lock(m_mutex);
        while (m_running)
        {
            m_wake.wait_until(lock, next, [this] { return !m_running || !m_jobs.empty(); });
            const auto jobs = std::exchange(m_jobs, {});
            lock.unlock();
            for (const auto &job : jobs)
                job();
            if (Clock::now() >= next)
            {
                look();
                next = Clock::now() + std::chrono::seconds(1);
            }
            lock.lock();
        }
        lock.unlock();
        m_open.clear(); // first, so nothing arrives any more
        m_in.reset();
        m_out.reset();
    }

    void look()
    {
        Names now = m_pretended;
        if (!m_pretend)
        {
#ifdef __APPLE__
            CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0, false); // here the Mac tells that a device came or went
#endif
            if (!m_in && m_tries > 0 && Clock::now() > m_again)
                begin();
            try
            {
                now = m_in ? names(*m_in) : Names();
            }
            catch (const RtMidiError &)
            {
                return;
            }
        }
        if (now == m_ports)
            return;
        m_ports = now;
        m_told.ports(now);
    }

    /** False when it can't be opened. On Windows that is because another program has it. */
    bool openNow(const std::string &name, bool on)
    {
        m_open.erase(name);
        if (!on || m_pretend)
            return true;
        if (!m_in)
            return false;
        Device device;
        try
        {
            const Names ins = names(*m_in), outs = names(*m_out);
            const auto in = std::find(ins.begin(), ins.end(), name), out = std::find(outs.begin(), outs.end(), name);
            if (in == ins.end())
                return false;
            device.from = std::make_unique<From>(From{name, this});
            device.in = std::make_unique<RtMidiIn>(RtMidi::UNSPECIFIED, "StageWire Console");
            device.in->ignoreTypes(false, false, true); // timecode is among what it leaves out otherwise
            device.in->setCallback(&Midi::heard, device.from.get());
            device.in->openPort(unsigned(in - ins.begin()), "Controls");
            if (out != outs.end()) // some only send
            {
                device.out = std::make_unique<RtMidiOut>(RtMidi::UNSPECIFIED, "StageWire Console");
                // A device that was just unplugged is no reason to stop
                device.out->setErrorCallback([](RtMidiError::Type, const std::string &, void *) {});
                device.out->openPort(unsigned(out - outs.begin()), "Lights and motors");
            }
        }
        catch (const RtMidiError &)
        {
            return false;
        }
        m_open[name] = std::move(device);
        return true;
    }

    void sendNow(const std::string &name, const Bytes &bytes)
    {
        if (m_pretend)
            return m_told.sent(name, bytes);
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

    /** Without MIDI the program goes on, and tries again a few times. */
    void begin()
    {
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
        m_again = Clock::now() + std::chrono::seconds(5);
    }

    struct From
    {
        std::string name;
        Midi *midi;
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
            from->midi->m_told.heard(from->name, *bytes);
    }

    /** The names of all ports, the same for the input and the output of a device. */
    static Names names(RtMidi &midi)
    {
        Names list;
        for (unsigned int i = 0; i < midi.getPortCount(); i++)
        {
            std::string name = midi.getPortName(i);
#ifdef __linux__
            static const std::regex client("^[^:]*:"), number(" \\d+:\\d+$");
            name = std::regex_replace(std::regex_replace(name, client, ""), number, "");
#elif defined(_WIN32)
            static const std::regex second("^MIDI(IN|OUT)(\\d+) \\((.*)\\)$");
            name = std::regex_replace(name, second, "$3, port $2");
#endif
            std::replace(name.begin(), name.end(), '\n', ' ');
            std::string one = name;
            for (int n = 2; std::find(list.begin(), list.end(), one) != list.end(); n++) // two of the same kind
                one = name + " (" + std::to_string(n) + ")";
            list.push_back(one);
        }
        return list;
    }

    const Told m_told;
    const bool m_pretend;
    std::mutex m_mutex;
    std::condition_variable m_wake;
    bool m_running = true;
    std::vector<std::function<void()>> m_jobs;

    // Only for the thread
    Names m_ports, m_pretended;
    std::unique_ptr<RtMidiIn> m_in; // only when m_out is there too
    std::unique_ptr<RtMidiOut> m_out;
    int m_tries = 10;
    Clock::time_point m_again;
    std::map<std::string, Device> m_open;
    std::thread m_thread; // last, so that everything it uses is there when it starts
};
