// When the program breaks on Windows, it says where in the log. Mac and Linux keep a report by themselves,
// and there Windows only gives a number.

#pragma once

#if defined(_WIN32) && (defined(_M_X64) || defined(__x86_64__))
#include <windows.h>
#include <dbghelp.h>

#include <cstdio>
#include <cstring>

inline LONG CALLBACK tellWhere(EXCEPTION_POINTERS *what)
{
    fprintf(stderr, "The program broke: %08lx in thread %lu\n", what->ExceptionRecord->ExceptionCode, GetCurrentThreadId());
    const HANDLE process = GetCurrentProcess();
    SymInitialize(process, nullptr, TRUE);
    CONTEXT at = *what->ContextRecord;
    for (int i = 0; i < 40 && at.Rip; i++)
    {
        char module[MAX_PATH] = "?";
        HMODULE of = nullptr;
        if (GetModuleHandleExA(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT, reinterpret_cast<LPCSTR>(at.Rip), &of))
            GetModuleFileNameA(of, module, sizeof(module));
        const char *file = strrchr(module, '\\');
        alignas(SYMBOL_INFO) char space[sizeof(SYMBOL_INFO) + 256] = {};
        SYMBOL_INFO *symbol = reinterpret_cast<SYMBOL_INFO *>(space);
        symbol->SizeOfStruct = sizeof(SYMBOL_INFO);
        symbol->MaxNameLen = 255;
        DWORD64 after = 0;
        const bool named = SymFromAddr(process, at.Rip, &after, symbol);
        fprintf(stderr, "  %s+%llx %s+%llx\n", file ? file + 1 : module, static_cast<unsigned long long>(at.Rip - reinterpret_cast<DWORD64>(of)),
                named ? symbol->Name : "?", static_cast<unsigned long long>(after));
        fflush(stderr);

        DWORD64 base = 0;
        if (const PRUNTIME_FUNCTION function = RtlLookupFunctionEntry(at.Rip, &base, nullptr))
        {
            void *handler = nullptr;
            DWORD64 frame = 0;
            RtlVirtualUnwind(UNW_FLAG_NHANDLER, base, at.Rip, function, &at, &handler, &frame, nullptr);
        }
        else // a function that keeps nothing on the stack, or a jump to nowhere: the way back is on top
        {
            at.Rip = *reinterpret_cast<DWORD64 *>(at.Rsp);
            at.Rsp += 8;
        }
    }
    return EXCEPTION_CONTINUE_SEARCH; // and then it stops, as it would have
}

inline void sayWhenItBreaks() { SetUnhandledExceptionFilter(tellWhere); }
#else
inline void sayWhenItBreaks() {}
#endif
