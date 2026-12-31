# Interrupts, DMA and RTOS use in drivers

Read this when the driver does more than simple blocking bus access. The project's existing drivers and the vendor's reference manual take priority over these defaults.

## Sharing data with an interrupt

- Prefer passing data through an RTOS queue, a stream buffer, or a ring buffer with one producer and one consumer.
- In a ring buffer, write the data first, then publish the new index with release ordering. Read the index with acquire ordering before reading the data.
- If you need a critical section, save the interrupt state, disable, do the least possible, and restore the saved state. Don't simply enable interrupts at the end, because the caller may have had them disabled.
- `volatile` stops the compiler from caching a value. It doesn't make an operation atomic or order it against other memory.

## Interrupt handlers

1. Read the status register and clear only the flags you handle.
2. Copy the data out if the hardware could overwrite it.
3. Signal a task with the RTOS's interrupt-safe function, and request a context switch if that function says so.
4. Return. No logging, waiting, allocation or floating point unless the project already allows it.

Check that the interrupt priority is allowed to call RTOS functions. On FreeRTOS for Cortex-M it must be numerically equal to or greater than `configMAX_SYSCALL_INTERRUPT_PRIORITY`.

Enable the interrupt last in `init`, after the context struct is complete. In `deinit`, disable it first.

## DMA buffers

| Question                                  | What to do                                                                                              |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Can the DMA controller reach this memory? | Check the memory map. Tightly coupled memory and external RAM often don't work.                         |
| Does the core have a data cache?          | Clean before transmit and invalidate after receive, or use uncached memory.                             |
| Is the buffer aligned?                    | Align to the transfer size. With a cache, align to the cache line and round the size up to a full line. |
| Who owns it during the transfer?          | The DMA. The caller must not touch, move or free it until the completion callback.                      |
| What ends the transfer?                   | Completion, error and timeout must all release the buffer and stop the channel.                         |

Don't use a local variable as a DMA buffer unless the function waits for the transfer to finish or be stopped on every path.

## Timeouts

- Compare elapsed time by subtraction, `(uint32_t)(now - start) >= timeout`, which stays correct when the counter wraps.
- After a bus timeout, bring the bus back to a known state. An I2C device can hold SDA low until it receives more clock pulses.

## Locking

- One mutex for each shared bus, held for a whole transaction and not for each byte.
- Never take a mutex in an interrupt.
- Don't hold a lock while calling a user callback.
