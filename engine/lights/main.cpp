// What the console can't do in JavaScript: send the DMX exactly on time, and reach MIDI controllers and sound inputs.
// It decides nothing. engine/console/main.mjs starts it and talks to it over its input and output:
//
//   in:   a letter, the length of what follows in 4 bytes (big end first), and what follows, in lines where it is text
//         S  protocol ("sacn", "artnet" or nothing), address to send from, address to send to (nothing for everyone)
//         L  levels: for every universe its number in 2 bytes, then 512 levels
//         O  1 or 0, name: open or close this MIDI controller
//         M  the length of the name in 1 byte, name, bytes: send this to it
//         A  number of the question, 1 or 0, channel, 1 or 0, name: listen to this sound input, and look which ones there are
//         T  a line for a pretended controller (midi.h)
//   out:  a line of JSON each
//         ["tick"]                     time to work out a frame
//         ["rate", 50, "reason"]       times sent in the last second, and why the system refuses the packets, if it does
//         ["ports", [name, ...]]       the MIDI controllers that are there now
//         ["opened", name, true]       the answer to O
//         ["midi", name, [byte, ...]]  what a controller sent
//         ["sent", name, [byte, ...]]  what a pretended one was sent
//         ["sound", number, {...}]     the answer to A
//         ["ltc", [[h, m, s, f, drop, frames per second, seconds ago], ...]]
//
//   lights [--id <32 hex digits>] [--times] [--pretend-midi] [--pretend-sound <file>]
//
// It stops when the input ends, so it never outlives the rules. The levels stay as they are when those are only late.

#include "crash.h"
#include "json.h"
#include "ltc.h"
#include "midi.h"
#include "output.h"

#include <algorithm>
#include <atomic>
#include <condition_variable>
#include <csignal>
#include <deque>

#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

// Writes the lines in a thread of its own, so that nothing here ever waits for the program that reads them
class Speaker
{
public:
    Speaker() : m_thread([this] { loop(); }) {}
    ~Speaker()
    {
        {
            std::lock_guard<std::mutex> lock(m_mutex);
            m_running = false;
        }
        m_wake.notify_all();
        m_thread.join();
    }
    void say(const std::string &line)
    {
        {
            std::lock_guard<std::mutex> lock(m_mutex);
            if (m_lines.size() > 100000) // nobody reads them
                return;
            m_lines.push_back(line);
        }
        m_wake.notify_all();
    }
    /** One is enough, also when several were missed */
    void tick()
    {
        {
            std::lock_guard<std::mutex> lock(m_mutex);
            m_tick = true;
        }
        m_wake.notify_all();
    }

private:
    void loop()
    {
#ifdef _WIN32
        SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_HIGHEST);
#elif defined(__APPLE__)
        pthread_set_qos_class_self_np(QOS_CLASS_USER_INTERACTIVE, 0);
#endif
        std::unique_lock<std::mutex> lock(m_mutex);
        while (m_running)
        {
            m_wake.wait(lock, [this] { return !m_running || m_tick || !m_lines.empty(); });
            std::string text;
            for (const std::string &line : std::exchange(m_lines, {}))
                text += line + "\n";
            if (std::exchange(m_tick, false))
                text += "[\"tick\"]\n";
            lock.unlock();
            fwrite(text.data(), 1, text.size(), stdout);
            fflush(stdout);
            lock.lock();
        }
    }

    std::mutex m_mutex;
    std::condition_variable m_wake;
    std::deque<std::string> m_lines;
    bool m_running = true, m_tick = false;
    std::thread m_thread; // last, so that everything it uses is there when it starts
};

static std::string message(const char *what, const std::string &name, const Midi::Bytes &bytes)
{
    std::string text;
    for (const unsigned char b : bytes)
        text += (text.empty() ? "" : ",") + json(int(b));
    return std::string("[\"") + what + "\"," + json(name) + ",[" + text + "]]";
}

static std::vector<std::string> linesOf(const Bytes &data)
{
    std::vector<std::string> lines(1);
    for (const uint8_t c : data)
        if (c == '\n')
            lines.emplace_back();
        else
            lines.back() += char(c);
    return lines;
}

static bool take(uint8_t *into, size_t size) { return size == 0 || fread(into, 1, size, stdin) == size; }

int main(int argc, char **argv)
{
    sayWhenItBreaks();
    bool timed = false, pretendMidi = false;
    std::string pretendSound, id;
    for (int i = 1; i < argc; i++)
    {
        const std::string one = argv[i];
        timed = timed || one == "--times";
        pretendMidi = pretendMidi || one == "--pretend-midi";
        if (one == "--pretend-sound" && i + 1 < argc)
            pretendSound = argv[++i];
        else if (one == "--id" && i + 1 < argc)
            id = argv[++i];
    }
#ifdef _WIN32
    WSADATA wsa;
    WSAStartup(MAKEWORD(2, 2), &wsa);
    _setmode(_fileno(stdin), _O_BINARY);
    _setmode(_fileno(stdout), _O_BINARY);
#else
    signal(SIGPIPE, SIG_IGN); // whoever reads us may be gone
#endif
    stayAwake();

    Speaker speaker;
    Lights lights(id);
    Midi midi({[&](const std::string &name, const Midi::Bytes &bytes) { speaker.say(message("midi", name, bytes)); },
               [&](const Midi::Names &names) { speaker.say("[\"ports\"," + json(names) + "]"); },
               [&](const std::string &name, bool open) { speaker.say("[\"opened\"," + json(name) + (open ? ",true]" : ",false]")); },
               [&](const std::string &name, const Midi::Bytes &bytes) { speaker.say(message("sent", name, bytes)); }},
              pretendMidi);
    std::atomic<Sound *> ready{nullptr}; // it can hear something before it is made completely
    Sound sound([&] { if (Sound *it = ready) speaker.say("[\"ltc\"," + it->take() + "]"); }, pretendSound);
    ready = &sound;

    std::atomic<bool> running{true};
    std::thread beat([&] {
        keepBeat();
        auto next = Clock::now();
        double told = seconds();
        std::vector<double> late, took;
        for (int frame = 1; running; frame++)
        {
            next += std::chrono::milliseconds(FRAME_MS);
            if (next < Clock::now()) // after a pause, such as a computer that slept, start again instead of catching up
                next = Clock::now();
            // Halfway, so that what is worked out now goes out at the next beat
            waitUntil(next - std::chrono::milliseconds(FRAME_MS / 2));
            speaker.tick();
            const double due = seconds() + std::chrono::duration<double>(next - Clock::now()).count();
            waitUntil(next);
            const double from = seconds();
            // A packet that gets lost would leave a light at the wrong level, so all of it goes out ten times a second anyway
            lights.send(frame % 5 == 0);
            if (from - told >= 1)
            {
                const auto [rate, why] = lights.status();
                speaker.say("[\"rate\"," + json(int(rate / (from - told) + 0.5)) + "," + json(why) + "]");
                told = from;
            }
            if (!timed)
                continue;
            late.push_back((from - due) * 1000);
            took.push_back((seconds() - from) * 1000);
            if (late.size() < 100)
                continue;
            std::sort(late.begin(), late.end());
            std::sort(took.begin(), took.end());
            fprintf(stderr, "TIMES  late %.1f/%.1f  send %.1f/%.1f\n", late[late.size() / 2], late.back(), took[took.size() / 2], took.back());
            late.clear();
            took.clear();
        }
    });

    for (uint8_t head[5]; take(head, 5);)
    {
        const size_t size = size_t(head[1]) << 24 | size_t(head[2]) << 16 | size_t(head[3]) << 8 | head[4];
        if (size > size_t(64) << 20)
            break;
        Bytes data(size);
        if (!take(data.data(), size))
            break;
        if (head[0] == 'L')
            lights.show(data);
        else if (head[0] == 'M')
        {
            if (!data.empty() && data.size() > data[0])
                midi.send(std::string(data.begin() + 1, data.begin() + 1 + data[0]), Bytes(data.begin() + 1 + data[0], data.end()));
        }
        else
        {
            const std::vector<std::string> lines = linesOf(data);
            if (head[0] == 'S' && lines.size() == 3)
                lights.set(lines[0], lines[1], lines[2]);
            else if (head[0] == 'O' && lines.size() == 2)
                midi.open(lines[1], lines[0] == "1");
            else if (head[0] == 'A' && lines.size() == 5)
                speaker.say("[\"sound\"," + json(atoi(lines[0].c_str())) + "," + sound.set(lines[1] == "1", lines[4], atoi(lines[2].c_str()), lines[3] == "1") + "]");
            else if (head[0] == 'T' && !data.empty())
                midi.pretend(lines[0]);
        }
    }
    running = false;
    beat.join();
    // Closing a sound input or a controller can hang, and nobody waits for it any more. The system closes them.
    fflush(stderr);
    _Exit(0);
}
