// Timecode as sound (SMPTE LTC): listens to an audio input through miniaudio and reads the times in it.
// What is done with them is decided by the rules (app/src/engine/timecode.js).

#pragma once

#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QString>
#include <QStringList>
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <condition_variable>
#include <cstdint>
#include <deque>
#include <functional>
#include <mutex>
#include <string>
#include <thread>
#include <utility>
#include <vector>

#include "miniaudio.h"

/** Reads one channel. The sound changes sides at the start of every bit, and once more in the middle of a
    bit that is 1. 80 bits are a frame, and the last 16 of them are always the same. */
class LtcReader
{
public:
    struct Frame
    {
        int h, m, s, f;
        bool drop;
        double perSecond; // how fast the frames come, or 0 when that is not clear yet
        double end;       // the sample where the frame ended
    };

    explicit LtcReader(double rate) : m_rate(rate), m_bit(rate / 2160) {}

    /** True when this sample ended a frame. */
    bool feed(float x, Frame &frame)
    {
        const double at = m_at++;
        m_loud = std::max(std::fabs(x), m_loud * 0.9995f);
        // Noise around zero is no change of sides, and neither are the ripples of an old tape
        const float side = std::max(0.002f, m_loud * 0.25f) * (m_high ? -1 : 1);
        const float before = std::exchange(m_before, x);
        if (m_high ? x > side : x < side)
            return false;
        m_high = !m_high;
        const double edge = at - (x == before ? 0 : std::min(1.f, (x - side) / (x - before))); // between the two samples
        const double length = edge - std::exchange(m_edge, edge);
        if (length > m_bit * 1.6 || length < m_bit * 0.25)
        {
            m_half = false; // silence, or something else than timecode
            m_bits = 0;
            return false;
        }
        const bool whole = length > m_bit * 0.75;
        // The speed is followed, so 24 to 30 frames work, and a tape that runs a little off
        m_bit = std::min(m_rate / 1500, std::max(m_rate / 3200, m_bit + ((whole ? length : length * 2) - m_bit) * 0.05));
        if (!whole && !m_half)
        {
            m_half = true;
            return false;
        }
        m_half = false;
        return bit(!whole, frame);
    }

private:
    bool bit(bool one, Frame &frame)
    {
        m_data = m_data >> 1 | uint64_t(m_last >> 15 & 1) << 63;
        m_last = uint16_t(m_last << 1 | int(one));
        m_bits++;
        if (m_last != 0x3ffd || m_bits < 80)
            return false;
        if (m_bits != 80)
            m_ends.clear();
        m_bits = 0;
        m_ends.push_back(m_edge);
        if (m_ends.size() > 250)
            m_ends.pop_front();
        auto number = [this](int from, int bits) { return int(m_data >> from & ((1u << bits) - 1)); };
        const int f = number(0, 4), s = number(16, 4), m = number(32, 4), h = number(48, 4);
        if (std::max({f, s, m, h}) > 9)
            return false;
        frame = {h + 10 * number(56, 2), m + 10 * number(40, 3), s + 10 * number(24, 3), f + 10 * number(8, 2), number(10, 1) == 1,
                 m_ends.size() < 25 ? 0 : double(m_ends.size() - 1) / (m_ends.back() - m_ends.front()) * m_rate, m_edge};
        return true;
    }

    double m_rate;
    double m_bit; // samples in a bit
    double m_at = 0, m_edge = 0;
    float m_before = 0, m_loud = 0;
    bool m_high = false, m_half = false;
    uint64_t m_data = 0;
    uint16_t m_last = 0;
    int m_bits = 0;
    std::deque<double> m_ends;
};

/** The audio inputs of this computer. Finding and opening them can take a while, so that has a thread. */
class Sound
{
public:
    /** `arrived` is called from another thread when take() has something. `pretend` is a sound file that
        is played as if it came in, for the tests. */
    Sound(std::function<void()> arrived, const QString &pretend) : m_arrived(std::move(arrived)), m_pretend(pretend.toStdString())
    {
        m_thread = std::thread([this] { work(); });
    }
    ~Sound()
    {
        {
            std::lock_guard<std::mutex> lock(m_mutex);
            m_running = false;
        }
        m_wake.notify_all();
        m_thread.join();
    }

    /** { on, name, channel, look }: listen to this input ("" is the usual one) and this channel of it (0 finds
        the one with timecode), and look which inputs there are. */
    QString set(const QJsonObject &wanted)
    {
        std::lock_guard<std::mutex> lock(m_mutex);
        const bool on = wanted["on"].toBool(), look = wanted["look"].toBool();
        const QString name = wanted["name"].toString();
        if (const int only = std::max(0, wanted["channel"].toInt()); only != m_only)
        {
            std::lock_guard<std::mutex> framesLock(m_framesMutex);
            m_only = only;
            m_frames.clear(); // they were on another channel
        }
        if (on != m_on || name != m_name || look)
        {
            m_on = on;
            m_name = name;
            m_look = m_look || look;
            m_changed = true;
            m_wake.notify_all();
        }
        const QJsonObject now{{"inputs", QJsonArray::fromStringList(m_inputs)}, {"open", m_open}, {"problem", m_problem},
                              {"channels", m_open ? int(m_channels) : 0}, {"found", m_open ? m_from + 1 : 0}, {"level", double(m_level.exchange(0))}};
        return QJsonDocument(now).toJson(QJsonDocument::Compact);
    }

    /** What was read since the last time: [[h, m, s, f, drop, frames per second, seconds ago], ...] */
    QString take()
    {
        std::lock_guard<std::mutex> lock(m_framesMutex);
        const auto now = std::chrono::steady_clock::now();
        QJsonArray all;
        for (const auto &[frame, when] : std::exchange(m_frames, {}))
            all.append(QJsonArray{frame.h, frame.m, frame.s, frame.f, frame.drop, frame.perSecond, std::chrono::duration<double>(now - when).count()});
        return QJsonDocument(all).toJson(QJsonDocument::Compact);
    }

private:
    using Clock = std::chrono::steady_clock;

    void work()
    {
        ma_context context;
        const bool there = m_pretend.empty() && ma_context_init(nullptr, 0, nullptr, &context) == MA_SUCCESS;
        ma_device device;
        bool open = false;
        QString name;
        std::unique_lock<std::mutex> lock(m_mutex);
        while (m_running)
        {
            m_changed = false;
            const bool on = m_on, look = std::exchange(m_look, false);
            const QString wanted = m_name;
            lock.unlock();

            if (open && (!on || wanted != name || m_gone))
            {
                close(device);
                open = false;
            }
            QString problem;
            QStringList inputs;
            const bool search = look || (on && !open);
            if (search && there)
            {
                ma_device_info *found = nullptr;
                ma_uint32 count = 0;
                if (ma_context_get_devices(&context, nullptr, nullptr, &found, &count) != MA_SUCCESS)
                    count = 0;
                const ma_device_id *id = nullptr;
                for (ma_uint32 i = 0; i < count; i++)
                {
                    const QString one = QString::fromUtf8(found[i].name);
                    if (one == wanted && !id)
                        id = &found[i].id;
                    inputs << one;
                }
                if (on && !open)
                {
                    m_gone = false;
                    if (!count)
                        problem = "This computer has no sound input";
                    else if (!wanted.isEmpty() && !id)
                        problem = QString("%1 is not there").arg(wanted);
                    else if (!start(context, device, id))
                        problem = "This sound input can't be opened";
                    else
                        open = true;
                }
            }
            else if (search && !m_pretend.empty())
            {
                inputs << "Pretended input";
                if (on && !open)
                    open = play();
            }
            name = wanted;

            lock.lock();
            if (search)
                m_inputs = inputs;
            m_open = open;
            m_problem = problem;
            // Again in a while when there is something to try again, or to see that a device went away
            if (m_on)
                m_wake.wait_for(lock, std::chrono::seconds(1), [this] { return m_changed || !m_running; });
            else
                m_wake.wait(lock, [this] { return m_changed || !m_running; });
        }
        lock.unlock();
        if (open)
            close(device);
        if (there)
            ma_context_uninit(&context);
    }

    bool start(ma_context &context, ma_device &device, const ma_device_id *id)
    {
        ma_device_config config = ma_device_config_init(ma_device_type_capture);
        config.capture.format = ma_format_f32;
        config.capture.channels = 0; // as it is
        config.sampleRate = 0;
        config.capture.pDeviceID = id;
        config.periodSizeInMilliseconds = 10;
        config.pUserData = this;
        config.dataCallback = [](ma_device *d, void *, const void *in, ma_uint32 count) {
            static_cast<Sound *>(d->pUserData)->hear(static_cast<const float *>(in), count);
        };
        config.notificationCallback = [](const ma_device_notification *what) {
            if (what->type == ma_device_notification_type_stopped)
                static_cast<Sound *>(what->pDevice->pUserData)->m_gone = true;
        };
        if (ma_device_init(&context, &config, &device) != MA_SUCCESS)
            return false;
        prepare(device.sampleRate, device.capture.channels);
        if (ma_device_start(&device) == MA_SUCCESS)
            return true;
        ma_device_uninit(&device);
        return false;
    }
    void close(ma_device &device)
    {
        if (m_pretend.empty())
            ma_device_uninit(&device);
        m_playing = false;
        if (m_player.joinable())
            m_player.join();
    }

    // The file goes at the speed of a sound card, a piece every 10 ms, and is silent after its end
    bool play()
    {
        ma_decoder file;
        const ma_decoder_config config = ma_decoder_config_init(ma_format_f32, 0, 0);
        if (ma_decoder_init_file(m_pretend.c_str(), &config, &file) != MA_SUCCESS)
            return false;
        const ma_uint32 channels = file.outputChannels, piece = file.outputSampleRate / 100;
        std::vector<float> all;
        for (ma_uint64 got = 1; got;)
        {
            const size_t from = all.size();
            all.resize(from + size_t(piece) * channels);
            got = 0;
            ma_decoder_read_pcm_frames(&file, all.data() + from, piece, &got);
            all.resize(from + size_t(got) * channels);
        }
        prepare(file.outputSampleRate, channels);
        ma_decoder_uninit(&file);
        m_playing = true;
        m_player = std::thread([this, all = std::move(all), channels, piece] {
            auto next = Clock::now();
            for (size_t from = 0; m_playing && from + size_t(piece) * channels <= all.size(); from += size_t(piece) * channels)
            {
                next += std::chrono::milliseconds(10);
                std::this_thread::sleep_until(next);
                hear(all.data() + from, piece);
            }
        });
        return true;
    }

    void prepare(ma_uint32 rate, ma_uint32 channels)
    {
        m_channels = channels;
        m_rate = rate;
        begin(m_only);
    }
    void begin(int only)
    {
        m_listening = only;
        m_heard = 0;
        m_from = -1;
        const int channels = int(m_channels);
        m_readers.assign(only ? only <= channels : std::min(channels, 16 /* SEARCHED in timecode.js */), LtcReader(m_rate));
    }

    // From the thread of the sound card. Without a chosen channel, the first one that has timecode counts.
    void hear(const float *in, ma_uint32 count)
    {
        const auto now = Clock::now();
        if (const int only = m_only; only != m_listening)
            begin(only);
        const size_t channels = m_channels, first = m_listening ? m_listening - 1 : 0;
        float peak = 0;
        std::vector<LtcReader::Frame> found;
        for (size_t c = 0; c < m_readers.size(); c++)
        {
            LtcReader::Frame frame;
            for (ma_uint32 i = 0; i < count; i++)
            {
                const float x = in[size_t(i) * channels + first + c];
                peak = std::max(peak, std::fabs(x));
                if (!m_readers[c].feed(x, frame))
                    continue;
                if (m_from >= 0 && m_from != int(first + c) && frame.end - m_last < m_rate)
                    continue;
                m_from = int(first + c);
                m_last = frame.end;
                found.push_back(frame);
            }
        }
        m_heard += count;
        for (float before = m_level; peak > before && !m_level.compare_exchange_weak(before, peak);) {}
        if (found.empty())
            return;
        {
            std::lock_guard<std::mutex> lock(m_framesMutex);
            if (m_only != m_listening) // another one was chosen just now
                return;
            for (const LtcReader::Frame &frame : found)
                m_frames.emplace_back(frame, now - std::chrono::microseconds(int64_t((m_heard - frame.end) / m_rate * 1e6)));
            if (m_frames.size() > 100) // nobody takes them
                m_frames.erase(m_frames.begin(), m_frames.end() - 100);
        }
        m_arrived();
    }

    const std::function<void()> m_arrived;
    const std::string m_pretend;
    std::mutex m_mutex;
    std::condition_variable m_wake;
    bool m_running = true, m_changed = false, m_on = false, m_look = false, m_open = false;
    QString m_name, m_problem;
    QStringList m_inputs;
    std::atomic<bool> m_gone{false}, m_playing{false};
    std::atomic<float> m_level{0};
    std::atomic<int> m_only{0}, m_from{-1}; // the chosen channel, from 1 on, and the one that timecode was found on, from 0 on
    std::atomic<ma_uint32> m_channels{0};

    // Only for the thread of the sound card
    std::vector<LtcReader> m_readers;
    double m_rate = 48000, m_heard = 0, m_last = 0;
    int m_listening = 0; // what the readers were made for

    std::mutex m_framesMutex;
    std::vector<std::pair<LtcReader::Frame, Clock::time_point>> m_frames;
    std::thread m_player, m_thread; // last, so that everything they use is there
};
