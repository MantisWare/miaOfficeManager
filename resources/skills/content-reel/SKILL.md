---
name: content-reel
description: Build reel frames with the owner's frame script.
allowed-tools: Bash
---

# Reel frames

Build the frames for a vertical reel. The contract is 1080 by 1920 pixels at 30 frames a second. The script applies Ken Burns moves, beat-reactive effects, lyric overlays, and an end card.

Inputs the script should receive, when the brief has them:

- the stills or the background frames
- the audio file
- the lyric lines and their times
- the end card text

1. Read `CONTENT_REEL_SCRIPT` from the environment. That path is the frame script. `resources/content/reel_engine.py` is the usual place once the owner adds it.
2. If the path is missing, the file is missing, or a required font is missing, stop. Say which one is missing. Do not guess a video.
3. Run the script. Leave the frames for the encode skill.
4. Do not queue or publish the reel.
