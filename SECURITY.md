# Security

HIKARI ./VIEWER is a personal, local tool.

- The server listens on `127.0.0.1` only. Do not expose it to a network (no port forwarding, tunnel or reverse proxy): there is **no password**.
- Any other app or user **on the same device** can reach the server while it runs, and read or change files under the root folder. Stop it (Ctrl+C) when done, use `--readonly`, or point it at a narrow folder.
- On a computer the default root can be your whole home folder, including private files. On a shared computer, pass a narrow folder.
- Writes require a custom header and a local Host/Origin, paths cannot leave the root, and nothing is permanently deleted (trash goes to `.hikari-trash`).
- HTML previews and files opened directly from the folder are sandboxed.

## Reporting a problem

Open a GitHub issue without private data, or use GitHub's private vulnerability reporting if it is enabled on the repository.
