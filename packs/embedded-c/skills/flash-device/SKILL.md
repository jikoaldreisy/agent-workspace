---

name: flash-device
description: Builds the firmware and flashes it to a connected board, after the user confirms the exact device, port and image. Use to upload firmware or program a board. Only the user can start it.
argument-hint: "[environment or board]"
user-only: true
---

# Flash a device

**Rule for every step:** don't write to, erase or reset any device until the user has confirmed the target in step 3. Flashing the wrong board can destroy its firmware or drive outputs that are connected to real equipment.

## 1. Find the tool and target

1. Read the build files to find the flashing method: `platformio.ini`, `sdkconfig`, `west.yml`, CMake flash targets, a Makefile, or project scripts. Use the project's own command if it has one.
2. Read the board or environment names. If there is more than one and the user didn't name one, ask.
3. See `references/flash-tools.md` for the common commands.

## 2. Build and look for devices

1. Build the image for the chosen target. Stop if the build fails.
2. Note the image path, its size and build time. Check that it is the file you just built.
3. List connected devices with a command that only reads. Don't use one that resets the board.
   - No device: stop, and suggest checking the cable, power, driver and port permissions.
   - Several devices: show them all and ask which one. Never pick the first one yourself.

In WSL, a container or a remote session, USB devices may not be visible. Say so instead of trying other ports.

## 3. Confirm the target

Show the user:

- **Board or environment** and MCU
- **Port or probe**, with its serial number if you have it
- **Image** path, size and build time
- **What will be overwritten:** only the application, or also the bootloader, partition table or stored settings
- **The exact command**

Ask: "Flash this image to this device?" Wait for a clear yes that refers to this target. If the port, device, image or command changes afterwards, ask again.

Ask separately, and explain the consequence, before anything that:

- Erases the whole chip or the stored settings
- Writes the bootloader or partition table
- Changes fuses, option bytes, read protection or secure boot, which can be permanent

## 4. Flash and verify

1. Run exactly the confirmed command.
2. Use the tool's verify option if it has one.
3. If it fails, show the error and stop. Don't retry with force, a full erase or another port without asking.
4. If the project has a serial monitor command, read the start-up output for a limited time, about ten seconds, and then close it so that the port is free.

## 5. Report

- Device, port, image and command used
- Whether the write was verified
- Start-up output, with any reset loop, assertion or watchdog message
- What the user should check on the device

Say "flashed and verified" only if the tool reported it. A successful write doesn't show that the firmware works.
