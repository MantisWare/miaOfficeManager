---
name: content-encode
description: Mux reel frames and audio into an MP4 and a smaller preview with FFmpeg.
allowed-tools: Bash
---

# Encode

Turn the reel frames and the audio into a file. The picture is 1080 by 1920 at 30 frames a second.

1. Check that `ffmpeg` runs (`ffmpeg -version`). If it does not, stop and say FFmpeg is not installed. Do not guess a video file.
2. Mux the frames and the audio into an MP4.
3. Make a smaller preview of that MP4.
4. If either command fails, stop and report the error.
5. Do not queue or publish the file.
