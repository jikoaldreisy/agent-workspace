# Flashing commands by tool

Prefer the project's own scripts and targets. Confirm options with the installed tool's `--help`. Replace every `<...>`; never guess a port, address or board name.

| Tool                | List devices (read only)                                  | Flash                                                               |
| ------------------- | --------------------------------------------------------- | ------------------------------------------------------------------- |
| PlatformIO          | `pio device list`                                         | `pio run -e <env> -t upload --upload-port <port>`                   |
| ESP-IDF             | list serial ports (see below)                             | `idf.py -p <port> flash`                                            |
| Zephyr              | `west flash --context` shows the runners, not the devices | `west flash` with the runner's option for the probe's serial number |
| Arduino CLI         | `arduino-cli board list`                                  | `arduino-cli upload -p <port> --fqbn <board> <sketch>`              |
| ST-Link (stlink)    | `st-info --probe`                                         | `st-flash --serial <serial> write <image.bin> <address>`            |
| STM32CubeProgrammer | `STM32_Programmer_CLI -l`                                 | `STM32_Programmer_CLI -c port=SWD sn=<serial> -w <image> -v`        |
| OpenOCD             | depends on the adapter                                    | `openocd -f <board.cfg> -c "program <image.elf> verify reset exit"` |
| picotool            | `picotool info`                                           | `picotool load -v -x <image.uf2>`                                   |
| probe-rs            | `probe-rs list`                                           | `probe-rs download --chip <chip> --verify <image.elf>`              |

## Finding serial ports

- **Linux:** `ls -l /dev/serial/by-id/` shows stable names with the device's identity. `/dev/ttyUSB0` can point to another board after replugging.
- **macOS:** `ls /dev/cu.*`
- **Windows (PowerShell):** `Get-CimInstance Win32_SerialPort`

## Things that catch people out

- PlatformIO and some other tools pick a port by themselves when none is given. Always pass the port the user confirmed.
- `esptool` commands that identify the chip reset the board, so they need confirmation first.
- A raw `.bin` file holds no address. Take it from the linker script or partition table. `.elf` and `.hex` files include theirs.
- `idf.py flash` also writes the bootloader and partition table. `idf.py app-flash` writes only the application.
- `idf.py erase-flash`, `pio run -t erase` and `st-flash erase` delete stored settings and calibration data as well.
- On Linux, "permission denied" on a port usually means that the user isn't in the `dialout` or `uucp` group. Don't work around it with `sudo`.
