#!/bin/sh
# The output test over multicast. QLC+ turns multicast loopback off, so the sender runs in its own
# network namespace, as if it were a second computer. Needs root, and a build from ../test.py.
#   sudo ./multicast_linux.sh [soak seconds]
set -e
here=$(cd "$(dirname "$0")" && pwd); engine=$(dirname "$here")
trap 'ip netns del enginetest' EXIT
ip netns add enginetest
ip link add et0 type veth peer name et1
ip link set et0 netns enginetest
ip netns exec enginetest ip addr add 10.78.0.1/24 dev et0
ip netns exec enginetest ip link set et0 up
ip netns exec enginetest ip link set lo up
ip netns exec enginetest ip route add 224.0.0.0/4 dev et0
ip addr add 10.78.0.2/24 dev et1
ip link set et1 up
python3 "$here/check.py" "$engine/build/output_test" "$engine/qlcplus" "$engine/build/plugins" 10.78.0.1 \
    --soak "${1:-20}" --multicast 10.78.0.2 --through "ip netns exec enginetest"
