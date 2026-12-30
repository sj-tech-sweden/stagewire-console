// Sends the DMX to the lights: sACN or Art-Net, 50 times a second, with nothing but the system's own sockets.
// A program of its own, so that nothing the rules do can hold it up. trial/engine.mjs starts it and talks to it:
//
//   in:   'S' settings, as three lines: protocol ("sacn", "artnet" or nothing), address to send from, address to send to
//         'L' levels: for every universe its number in 2 bytes, then 512 levels
//         each as: the letter, the length of what follows in 4 bytes (big end first), what follows
//   out:  lines. "tick": time to work out a frame. "rate 50 <reason>": times sent in the last second, and why the system
//         refuses the packets, if it does. With --times it writes on the error output how late it was and how long sending took
//
// It stops when the input ends, so a crash of the rules stops the output, as in engine/console. Because it is a program
// of its own it could also hold the last levels until the rules are back. Then the next start has to take it over, or two send at once.

#include <algorithm>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <map>
#include <mutex>
#include <random>
#include <string>
#include <thread>
#include <utility>
#include <vector>

#ifdef _WIN32
#define NOMINMAX
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <mmsystem.h>
#include <fcntl.h>
#include <io.h>
#else
#include <arpa/inet.h>
#include <cerrno>
#include <csignal>
#include <ifaddrs.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>
typedef int SOCKET;
static const SOCKET INVALID_SOCKET = -1;
#define closesocket close
#endif
#ifdef __APPLE__
#include <mach/mach.h>
#include <mach/mach_time.h>
#include <pthread.h>
#endif

using Clock = std::chrono::steady_clock;
using Bytes = std::vector<uint8_t>;
static const int FRAME_MS = 20, SLOTS = 512;

static double seconds() { return std::chrono::duration<double>(Clock::now().time_since_epoch()).count(); }

// The same as keepBeat() and waitUntil() in engine/console/main.cpp
static void keepBeat()
{
#ifdef __APPLE__
    mach_timebase_info_data_t base;
    mach_timebase_info(&base);
    const double perMs = 1e6 * base.denom / base.numer;
    thread_time_constraint_policy_data_t want;
    want.period = uint32_t(FRAME_MS * perMs);
    want.computation = uint32_t(1 * perMs);
    want.constraint = uint32_t(4 * perMs);
    want.preemptible = 1;
    thread_policy_set(pthread_mach_thread_np(pthread_self()), THREAD_TIME_CONSTRAINT_POLICY, reinterpret_cast<thread_policy_t>(&want), THREAD_TIME_CONSTRAINT_POLICY_COUNT);
#elif defined(_WIN32)
    timeBeginPeriod(1);
    SetPriorityClass(GetCurrentProcess(), HIGH_PRIORITY_CLASS);
    PROCESS_POWER_THROTTLING_STATE power = {};
    power.Version = PROCESS_POWER_THROTTLING_CURRENT_VERSION;
    power.ControlMask = PROCESS_POWER_THROTTLING_EXECUTION_SPEED;
    SetProcessInformation(GetCurrentProcess(), ProcessPowerThrottling, &power, sizeof(power));
#ifdef PROCESS_POWER_THROTTLING_IGNORE_TIMER_RESOLUTION
    power.ControlMask = PROCESS_POWER_THROTTLING_IGNORE_TIMER_RESOLUTION; // apart, because Windows 10 does not know it
    SetProcessInformation(GetCurrentProcess(), ProcessPowerThrottling, &power, sizeof(power));
#endif
    SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL);
#endif
}

static void waitUntil(Clock::time_point when)
{
#ifdef __APPLE__
    mach_timebase_info_data_t base;
    mach_timebase_info(&base);
    const double ns = std::chrono::duration<double, std::nano>(when - Clock::now()).count();
    if (ns > 0)
        mach_wait_until(mach_absolute_time() + uint64_t(ns * base.denom / base.numer));
#else
    std::this_thread::sleep_until(when);
#endif
}

static std::string lastError()
{
#ifdef _WIN32
    const int code = WSAGetLastError();
    char text[256] = "";
    FormatMessageA(FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS, nullptr, DWORD(code), 0, text, sizeof text, nullptr);
    std::string found = text;
#else
    std::string found = strerror(errno);
#endif
    while (!found.empty() && (found.back() == '\n' || found.back() == '\r' || found.back() == '.'))
        found.pop_back();
    return found.empty() ? "no reason given" : found;
}

// The broadcast address of the network that this address is in
static uint32_t broadcastOf(uint32_t own)
{
    uint32_t found = INADDR_BROADCAST;
#ifdef _WIN32
    SOCKET s = socket(AF_INET, SOCK_DGRAM, 0);
    INTERFACE_INFO list[64];
    DWORD size = 0;
    if (WSAIoctl(s, SIO_GET_INTERFACE_LIST, nullptr, 0, list, sizeof list, &size, nullptr, nullptr) == 0)
        for (size_t i = 0; i < size / sizeof *list; i++)
            if (list[i].iiAddress.AddressIn.sin_addr.s_addr == own)
                found = own | ~list[i].iiNetmask.AddressIn.sin_addr.s_addr;
    closesocket(s);
#else
    ifaddrs *all = nullptr;
    if (getifaddrs(&all) == 0)
        for (ifaddrs *one = all; one; one = one->ifa_next)
            if (one->ifa_addr && one->ifa_netmask && one->ifa_addr->sa_family == AF_INET && reinterpret_cast<sockaddr_in *>(one->ifa_addr)->sin_addr.s_addr == own)
                found = own | ~reinterpret_cast<sockaddr_in *>(one->ifa_netmask)->sin_addr.s_addr;
    freeifaddrs(all);
#endif
    return found;
}

static void put16(uint8_t *at, int value) { at[0] = uint8_t(value >> 8); at[1] = uint8_t(value); }

class Lights
{
public:
    void set(const std::string &protocol, const std::string &network, const std::string &target)
    {
        std::lock_guard<std::mutex> lock(m_mutex);
        if (m_socket != INVALID_SOCKET)
            closesocket(m_socket);
        m_socket = INVALID_SOCKET;
        m_sent.clear();
        m_why.clear();
        m_sacn = protocol == "sacn";
        if (!m_sacn && protocol != "artnet")
            return;
        m_socket = socket(AF_INET, SOCK_DGRAM, 0);
        sockaddr_in own = {};
        own.sin_family = AF_INET;
        const int yes = 1;
        m_to = 0;
        if (m_socket == INVALID_SOCKET || inet_pton(AF_INET, network.c_str(), &own.sin_addr) != 1 || bind(m_socket, reinterpret_cast<sockaddr *>(&own), sizeof own) != 0)
            m_why = lastError();
        else if (!target.empty())
        {
            if (inet_pton(AF_INET, target.c_str(), &m_to) != 1)
                m_why = "that is not an address";
        }
        else if (m_sacn)
        {
            // Which card, and also to programs on this computer: QLC+ switches that off
            setsockopt(m_socket, IPPROTO_IP, IP_MULTICAST_IF, reinterpret_cast<const char *>(&own.sin_addr), sizeof own.sin_addr);
            const unsigned char loop = 1;
#ifdef _WIN32
            const DWORD wide = loop;
            setsockopt(m_socket, IPPROTO_IP, IP_MULTICAST_LOOP, reinterpret_cast<const char *>(&wide), sizeof wide);
#else
            setsockopt(m_socket, IPPROTO_IP, IP_MULTICAST_LOOP, &loop, sizeof loop);
#endif
        }
        else
        {
            m_to = network == "127.0.0.1" ? own.sin_addr.s_addr : broadcastOf(own.sin_addr.s_addr);
            setsockopt(m_socket, SOL_SOCKET, SO_BROADCAST, reinterpret_cast<const char *>(&yes), sizeof yes);
        }
        if (!m_why.empty() && m_socket != INVALID_SOCKET)
        {
            closesocket(m_socket);
            m_socket = INVALID_SOCKET;
        }
    }

    void show(const Bytes &data)
    {
        std::lock_guard<std::mutex> lock(m_mutex);
        m_levels.clear();
        for (size_t at = 0; at + 2 + SLOTS <= data.size(); at += 2 + SLOTS)
            m_levels[data[at] << 8 | data[at + 1]] = Bytes(data.begin() + long(at) + 2, data.begin() + long(at) + 2 + SLOTS);
    }

    /** One time everything. sACN always, Art-Net what changed, and all of it ten times a second. */
    void send(bool repeat)
    {
        std::lock_guard<std::mutex> lock(m_mutex);
        if (m_socket == INVALID_SOCKET || m_levels.empty())
            return;
        std::string why;
        for (const auto &[universe, levels] : m_levels)
        {
            if (!m_sacn && !repeat && m_sent[universe] == levels)
                continue;
            if (!(m_sacn ? sacn(universe, levels) : artnet(universe, levels)))
                why = lastError();
            m_sent[universe] = levels;
        }
        m_why = why;
        m_count++;
    }

    std::string status()
    {
        std::lock_guard<std::mutex> lock(m_mutex);
        return "rate " + std::to_string(std::exchange(m_count, 0)) + " " + m_why;
    }

private:
    bool out(const uint8_t *data, int size, uint32_t address, int port)
    {
        sockaddr_in to = {};
        to.sin_family = AF_INET;
        to.sin_port = htons(uint16_t(port));
        to.sin_addr.s_addr = address;
        return sendto(m_socket, reinterpret_cast<const char *>(data), size, 0, reinterpret_cast<sockaddr *>(&to), sizeof to) == size;
    }

    // ANSI E1.31, chapter 4: three layers, each with its length and 0x7 in front of it
    bool sacn(int universe, const Bytes &levels)
    {
        uint8_t p[126 + SLOTS] = {};
        const int size = sizeof p;
        put16(p, 0x0010);
        memcpy(p + 4, "ASC-E1.17\0\0\0", 12);
        put16(p + 16, 0x7000 | (size - 16));
        p[21] = 4;
        memcpy(p + 22, m_id, 16);
        put16(p + 38, 0x7000 | (size - 38));
        p[43] = 2;
        strcpy(reinterpret_cast<char *>(p + 44), "StageWire Console");
        p[108] = 100; // priority
        p[111] = m_number[universe]++;
        put16(p + 113, universe);
        put16(p + 115, 0x7000 | (size - 115));
        p[117] = 2;
        p[118] = 0xa1;
        p[122] = 1;
        put16(p + 123, SLOTS + 1);
        memcpy(p + 126, levels.data(), SLOTS);
        return out(p, size, m_to ? m_to : htonl(0xefff0000u | uint32_t(universe)), 5568);
    }

    // Art-Net 4, ArtDmx. Its universes count from 0.
    bool artnet(int universe, const Bytes &levels)
    {
        uint8_t p[18 + SLOTS] = {};
        memcpy(p, "Art-Net", 8);
        p[9] = 0x50;
        p[11] = 14;
        uint8_t &number = m_number[universe];
        number = number == 255 ? 1 : uint8_t(number + 1); // 0 would say that we don't count
        p[12] = number;
        p[14] = uint8_t(universe - 1);
        p[15] = uint8_t((universe - 1) >> 8);
        put16(p + 16, SLOTS);
        memcpy(p + 18, levels.data(), SLOTS);
        return out(p, sizeof p, m_to, 6454);
    }

    static const uint8_t *id()
    {
        // Who we are, for receivers that keep sources apart. A finished one would keep it between starts.
        static uint8_t made[16];
        std::random_device random;
        for (uint8_t &b : made)
            b = uint8_t(random());
        made[6] = uint8_t((made[6] & 0x0f) | 0x40);
        made[8] = uint8_t((made[8] & 0x3f) | 0x80);
        return made;
    }

    std::mutex m_mutex;
    SOCKET m_socket = INVALID_SOCKET;
    bool m_sacn = true;
    uint32_t m_to = 0; // as the network has it, 0 is multicast
    const uint8_t *m_id = id();
    std::map<int, Bytes> m_levels, m_sent;
    std::map<int, uint8_t> m_number;
    std::string m_why;
    int m_count = 0;
};

static void say(const std::string &line)
{
    fwrite((line + "\n").data(), 1, line.size() + 1, stdout);
    fflush(stdout);
}

static bool take(uint8_t *into, size_t size) { return size == 0 || fread(into, 1, size, stdin) == size; }

int main(int argc, char **argv)
{
    const bool timed = argc > 1 && !strcmp(argv[1], "--times");
#ifdef _WIN32
    WSADATA wsa;
    WSAStartup(MAKEWORD(2, 2), &wsa);
    _setmode(_fileno(stdin), _O_BINARY);
    _setmode(_fileno(stdout), _O_BINARY);
#else
    signal(SIGPIPE, SIG_IGN); // whoever reads us may be gone
#endif
    Lights lights;
    std::atomic<bool> running{true};

    // What waits for the other program is apart from what sends, so a full pipe never holds up the lights
    std::mutex mutex;
    std::condition_variable wake;
    bool due = false;
    std::thread beat([&] {
        keepBeat();
        auto next = Clock::now();
        std::vector<double> late, took;
        for (int frame = 1; running; frame++)
        {
            next += std::chrono::milliseconds(FRAME_MS);
            if (next < Clock::now()) // after a pause, such as a computer that slept
                next = Clock::now();
            waitUntil(next - std::chrono::milliseconds(FRAME_MS / 2));
            {
                std::lock_guard<std::mutex> lock(mutex);
                due = true;
            }
            wake.notify_one();
            const double at = seconds() + std::chrono::duration<double>(next - Clock::now()).count();
            waitUntil(next);
            const double from = seconds();
            lights.send(frame % 5 == 0);
            if (!timed)
                continue;
            late.push_back((from - at) * 1000);
            took.push_back((seconds() - from) * 1000);
            if (late.size() < 250)
                continue;
            std::sort(late.begin(), late.end());
            std::sort(took.begin(), took.end());
            fprintf(stderr, "TIMES  late %.2f/%.2f  send %.2f/%.2f\n", late[125], late.back(), took[125], took.back());
            late.clear();
            took.clear();
        }
    });
    std::thread talk([&] {
        double told = seconds();
        while (running)
        {
            {
                std::unique_lock<std::mutex> lock(mutex);
                wake.wait(lock, [&] { return due || !running; });
                due = false;
            }
            say("tick"); // one, also when several were missed
            if (seconds() - told >= 1)
            {
                told = seconds();
                say(lights.status());
            }
        }
    });
#ifdef _WIN32
    SetThreadPriority(talk.native_handle(), THREAD_PRIORITY_HIGHEST);
#endif

    for (uint8_t head[5]; take(head, 5);)
    {
        const size_t size = size_t(head[1]) << 24 | size_t(head[2]) << 16 | size_t(head[3]) << 8 | head[4];
        if (size > 64u << 20)
            break;
        Bytes data(size);
        if (!take(data.data(), size))
            break;
        if (head[0] == 'L')
            lights.show(data);
        if (head[0] == 'S')
        {
            const std::string text(data.begin(), data.end());
            const size_t one = text.find('\n'), two = text.find('\n', one + 1);
            if (one != std::string::npos && two != std::string::npos)
                lights.set(text.substr(0, one), text.substr(one + 1, two - one - 1), text.substr(two + 1));
        }
    }
    running = false;
    beat.join();
    {
        std::lock_guard<std::mutex> lock(mutex);
        due = true;
    }
    wake.notify_one();
    talk.join();
    return 0;
}
