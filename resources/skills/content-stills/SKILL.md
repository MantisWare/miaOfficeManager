---
name: content-stills
description: Make one still with the owner's local image command.
allowed-tools: Bash
---

# Stills

Make one still from a brief. Do not invent a second image vendor, and do not send the brief to a cloud image service.

1. Read `CONTENT_IMAGE_COMMAND` from the environment.
2. If that command is missing or empty, stop. Tell the owner the image command is not set, and do not guess a picture.
3. Run that command with the brief. Keep the file it writes.
4. If the command fails, stop and report the error. Do not substitute another tool.
5. Do not queue or publish the still.
