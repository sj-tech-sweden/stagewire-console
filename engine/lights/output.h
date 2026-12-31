// The DMX to the lights: sACN or Art-Net, with nothing but the system's own sockets, and the exact beat it goes out on.
#pragma once

#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <map>
#include <mutex>
#include <string>
#include <thread>
#include <utility>
#include <vector>

#ifdef _WIN32
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <mmsystem.h>
#else
#include <arpa/inet.h>
#include <cerrno>
#include <fcntl.h>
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
#include <objc/message.h>
#include <pthread.h>
#endif

using Clock = std::chrono::steady_clock;
using Bytes = std::vector<uint8_t>;
static const int FRAME_MS = 20;
static const size_t SLOTS = 512;

static double seconds() { return std::chrono::duration<double>(Clock::now().time_since_epoch()).count(); }

// The thread that sends gets what sound programs get: a promise from macOS to wake it on time. An ordinary
// sleep came up to 76 ms late on GitHub's Macs. On Windows it goes before everything else.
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
    if (thread_policy_set(pthread_mach_thread_np(pthread_self()), THREAD_TIME_CONSTRAINT_POLICY, reinterpret_cast<thread_policy_t>(&want), THREAD_TIME_CONSTRAINT_POLICY_COUNT) != KERN_SUCCESS)
        fprintf(stderr, "macOS refused exact timing for the lights\n");
#elif defined(_WIN32)
    SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL);
#endif
}

// Exact timers for the whole program, which has no window. It also keeps the Mac from going to sleep by itself during a show.
static void stayAwake()
{
#ifdef __APPLE__
    const auto get = reinterpret_cast<id (*)(id, SEL)>(objc_msgSend);
    const auto text = reinterpret_cast<id (*)(id, SEL, const char *)>(objc_msgSend);
    const auto begin = reinterpret_cast<id (*)(id, SEL, uint64_t, id)>(objc_msgSend);
    const id info = get(reinterpret_cast<id>(objc_getClass("NSProcessInfo")), sel_registerName("processInfo"));
    const id why = text(reinterpret_cast<id>(objc_getClass("NSString")), sel_registerName("stringWithUTF8String:"), "Sending DMX to the lights");
    const uint64_t userInitiated = 0x00FFFFFF, latencyCritical = 0xFF00000000;
    get(begin(info, sel_registerName("beginActivityWithOptions:reason:"), userInitiated | latencyCritical, why), sel_registerName("retain"));
#elif defined(_WIN32)
    timeBeginPeriod(1); // Windows times in steps of 16 ms unless a program asks for better
    SetPriorityClass(GetCurrentProcess(), HIGH_PRIORITY_CLASS);
    // Full speed and exact timers, not the power saving that background programs get
    PROCESS_POWER_THROTTLING_STATE power = {};
    power.Version = PROCESS_POWER_THROTTLING_CURRENT_VERSION;
    power.ControlMask = PROCESS_POWER_THROTTLING_EXECUTION_SPEED;
    SetProcessInformation(GetCurrentProcess(), ProcessPowerThrottling, &power, sizeof(power));
#ifdef PROCESS_POWER_THROTTLING_IGNORE_TIMER_RESOLUTION
    power.ControlMask = PROCESS_POWER_THROTTLING_IGNORE_TIMER_RESOLUTION; // apart, because Windows 10 does not know it
    SetProcessInformation(GetCurrentProcess(), ProcessPowerThrottling, &power, sizeof(power));
#endif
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
    wchar_t wide[256] = L"";
    char text[1024] = ""; // in the language of this computer, so as UTF-8
    FormatMessageW(FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS, nullptr, DWORD(code), 0, wide, 256, nullptr);
    WideCharToMultiByte(CP_UTF8, 0, wide, -1, text, sizeof text, nullptr, nullptr);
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
    /** `id` says who we are, as 32 hex digits, for receivers that keep sources apart. It stays the same after an accident:
        another one would leave the old levels standing beside the new ones for 2.5 seconds. */
    explicit Lights(const std::string &id)
    {
        for (size_t i = 0; i < sizeof m_id && i * 2 + 1 < id.size(); i++)
            m_id[i] = uint8_t(strtol(id.substr(i * 2, 2).c_str(), nullptr, 16));
    }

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
            // On this network, and also to programs on this computer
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
        // A network that can't keep up must not hold up the beat. Then it says so, and the next packet is newer anyway
#ifdef _WIN32
        u_long now = 1;
        ioctlsocket(m_socket, FIONBIO, &now);
#else
        fcntl(m_socket, F_SETFL, fcntl(m_socket, F_GETFL) | O_NONBLOCK);
#endif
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
        bool tried = false;
        for (const auto &[universe, levels] : m_levels)
        {
            if (!m_sacn && !repeat && m_sent[universe] == levels)
                continue;
            tried = true;
            if (!(m_sacn ? sacn(universe, levels) : artnet(universe, levels)))
                why = lastError();
            m_sent[universe] = levels;
        }
        if (tried) // Art-Net that stands still sends nothing most times, and that says nothing about the network
            m_why = why;
        m_count++;
    }

    /** How many times it sent since the last time, and why the system refuses the packets, if it does. */
    std::pair<int, std::string> status()
    {
        std::lock_guard<std::mutex> lock(m_mutex);
        return {std::exchange(m_count, 0), m_why};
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
        const int size = int(sizeof p);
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

    std::mutex m_mutex;
    SOCKET m_socket = INVALID_SOCKET;
    bool m_sacn = true;
    uint32_t m_to = 0; // as the network has it, 0 is multicast
    uint8_t m_id[16] = {};
    std::map<int, Bytes> m_levels, m_sent;
    std::map<int, uint8_t> m_number;
    std::string m_why;
    int m_count = 0;
};
