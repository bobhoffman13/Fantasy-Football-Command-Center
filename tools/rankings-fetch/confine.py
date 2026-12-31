#!/usr/bin/env python3
"""Start a program that may open TCP connections only to the given ports (Linux Landlock, no root needed).

A Tailscale node without its own network device passes a connection to a port it does not serve on to the same port on
127.0.0.1. Under this rule the kernel refuses that, for the program and everything it starts. Not covered: UDP, and
listening. If the rule cannot be set, the program is not started.

Usage: python3 -I confine.py PORT[,PORT...] -- PROGRAM [ARGS...]
"""
import ctypes
import os
import struct
import sys

# System calls 444 to 446: the same numbers on every architecture.
CREATE_RULESET, ADD_RULE, RESTRICT_SELF = 444, 445, 446
ABI_VERSION = 1          # flag: only ask which version the kernel has
CONNECT_TCP = 1 << 1
NET_PORT = 2
NO_NEW_PRIVS = 38


def main(argv):
    if len(argv) < 4 or argv[2] != '--':
        sys.exit(__doc__.strip().splitlines()[-1])
    if not all(p.isascii() and p.isdigit() and 1 <= int(p) <= 65535 for p in argv[1].split(',')):
        sys.exit('confine: ports must be numbers from 1 to 65535')
    libc = ctypes.CDLL(None, use_errno=True)

    def check(what, result):
        if result < 0:
            sys.exit(f'confine: {what}: {os.strerror(ctypes.get_errno())}; not started')
        return result

    def syscall(what, number, *args):
        return check(what, libc.syscall(ctypes.c_long(number), *args))

    zero = ctypes.c_uint32(0)
    if syscall('Landlock', CREATE_RULESET, None, ctypes.c_size_t(0), ctypes.c_uint32(ABI_VERSION)) < 4:
        sys.exit('confine: this kernel cannot limit TCP connections; not started')
    rules = struct.pack('=QQ', 0, CONNECT_TCP)  # files: not touched; TCP connections: refused unless allowed below
    fd = syscall('rule set', CREATE_RULESET, rules, ctypes.c_size_t(len(rules)), zero)
    for p in argv[1].split(','):
        syscall(f'port {p}', ADD_RULE, ctypes.c_int(fd), ctypes.c_int(NET_PORT), struct.pack('=QQ', CONNECT_TCP, int(p)), zero)
    check('no_new_privs', libc.prctl(NO_NEW_PRIVS, *(ctypes.c_ulong(x) for x in (1, 0, 0, 0))))
    syscall('restriction', RESTRICT_SELF, ctypes.c_int(fd), zero)
    os.close(fd)
    try:
        os.execv(argv[3], argv[3:])
    except OSError as e:
        sys.exit(f'confine: {argv[3]}: {e.strerror}')


main(sys.argv)
