// A MIDI controller that isn't there, for the test on a Mac: the system makes it look like a real one.
//   fake_midi <name>
// Lines in: "176 1 64" is sent. Lines out: "MIDI <name>: 176 1 64" is what came in.

#include <cstdio>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

#include "RtMidi.h"

int main(int argc, char **argv)
{
    const std::string name = argc > 1 ? argv[1] : "X-TOUCH COMPACT";
    try
    {
        RtMidiOut out(RtMidi::UNSPECIFIED, "Fake controller");
        RtMidiIn in(RtMidi::UNSPECIFIED, "Fake controller");
        in.setCallback([](double, std::vector<unsigned char> *bytes, void *user) {
            std::ostringstream line;
            line << "MIDI " << *static_cast<const std::string *>(user) << ":";
            for (const unsigned char b : *bytes)
                line << " " << int(b);
            puts(line.str().c_str());
            fflush(stdout);
        }, const_cast<std::string *>(&name));
        in.openVirtualPort(name);
        out.openVirtualPort(name);
        puts("ready");
        fflush(stdout);
        std::string text;
        while (std::getline(std::cin, text))
        {
            std::istringstream line(text);
            std::vector<unsigned char> bytes;
            for (int b; line >> b;)
                bytes.push_back(static_cast<unsigned char>(b));
            if (!bytes.empty())
                out.sendMessage(&bytes);
        }
        return 0;
    }
    catch (const RtMidiError &e)
    {
        fprintf(stderr, "%s\n", e.what());
        return 1;
    }
}
