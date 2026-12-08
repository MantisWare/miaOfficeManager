#!/bin/sh
# Desktop guest: one X display, a window manager, and a terminal.
# The office drives this with docker exec. Nothing listens on a host port.
export DISPLAY=:1
mkdir -p /home/agent /tmp
Xvfb :1 -screen 0 1280x800x24 -ac >/tmp/xvfb.log 2>&1 &
i=0
while [ "$i" -lt 30 ]; do
  if xdpyinfo >/dev/null 2>&1; then
    break
  fi
  i=$((i + 1))
  sleep 0.2
done
fluxbox >/tmp/fluxbox.log 2>&1 &
xterm -geometry 80x24+32+32 -title "Agent desktop" >/tmp/xterm.log 2>&1 &
touch /tmp/desktop-ready
while true; do
  sleep 3600
done
