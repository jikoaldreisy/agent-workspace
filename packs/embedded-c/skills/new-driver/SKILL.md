---

name: new-driver
description: Writes a C or C++ driver for a sensor, peripheral or external chip, following the project's own driver structure and error handling. Use when asked to "write a driver", "add support for this sensor", or to talk to a device over I2C, SPI, UART, CAN or GPIO.
argument-hint: "<device and bus>"
kind: implementation
---

# Write a device driver

## 1. Collect the facts

1. Identify the MCU, board, framework and RTOS from the build files.
2. Open two existing drivers. Note the folder, naming, handle or context struct, error type, logging, locking, and how they reach the bus.
3. Check whether the framework or a library already in the project supports this device. If so, suggest that first.
4. Get the hardware details: bus and address, pins, clock speed and mode, interrupt line, power and reset lines, timing limits.

Take register addresses, bit fields, reset values and timing from a datasheet or from code already in the project. **Never write them from memory.** If you don't have the datasheet, ask the user for the file or the relevant pages, and list exactly what you need.

## 2. Design the interface

Follow the existing drivers. If there are none:

- A context struct that the caller owns. No hidden global state, so two devices can exist.
- `init`, `deinit`, and one function for each thing the caller needs
- One error type, returned by every function that can fail
- Bus access through function pointers or the project's bus layer, so the logic can be tested without hardware
- Units in names or comments, such as `timeout_ms` or `temperature_mdegc`

Decide and write down: which functions block and for how long, which may be called from an interrupt, and whether two tasks may use one device.

Show the user the header before writing the implementation if it is more than a few functions.

## 3. Write it

- Define registers and masks as named constants, with the datasheet section in a comment.
- In `init`, read the ID or a known register to confirm that the device answers before configuring it.
- Give every wait a timeout, and check every return code.
- Limit every length and index. Convert multi-byte values explicitly instead of casting a buffer to a struct.
- Keep interrupt handlers short: save the event, wake a task, return.
- Leave the device in a safe, known state when something fails.

If the driver uses interrupts, DMA or an RTOS, read `references/interrupts-and-dma.md` before writing that part.

## 4. Add it to the build and test it

1. Add the files to the build the way the other drivers are added.
2. Use the project's configuration for pins and addresses, not constants in the driver.
3. If the project has host tests, use a fake bus to test: normal reads, value conversion at its limits, no answer, a wrong ID, and a timeout.
4. Add a minimal usage example where the project keeps them.

If there are no host tests, don't add a framework. Write a short manual test plan with the expected values.

## 5. Run the project's checks

1. Find the build, test and static analysis commands in the build files, README or CI configuration.
2. Build for every target that includes the driver. Fix all errors and any new warnings.
3. Run the host tests and static analysis if the project has them, and fix every failure this change caused. Repeat until they pass.
4. Report the change in flash and RAM use if the build prints it.

Don't flash a device from this skill. Tell the user that they can start `flash-device`.

Report the files, the interface, the source of each hardware value, and what still has to be verified on real hardware.
