// Writes what the lights program says as JSON. It never has to read any.
#pragma once

#include <cmath>
#include <cstdio>
#include <string>
#include <vector>

inline std::string json(int value) { return std::to_string(value); }
inline std::string json(double value)
{
    // A comma in some languages, but this program never sets one
    char text[40];
    snprintf(text, sizeof text, "%.6f", std::isfinite(value) ? value : 0); // JSON has no word for anything else
    return text;
}
inline std::string json(const std::string &value)
{
    std::string text = "\"";
    for (const char c : value)
    {
        if (c == '"' || c == '\\')
            text += '\\';
        if (static_cast<unsigned char>(c) < 0x20)
            text += ' ';
        else
            text += c;
    }
    return text + "\"";
}
inline std::string json(const std::vector<std::string> &list)
{
    std::string text;
    for (const std::string &one : list)
        text += (text.empty() ? "" : ",") + json(one);
    return "[" + text + "]";
}
