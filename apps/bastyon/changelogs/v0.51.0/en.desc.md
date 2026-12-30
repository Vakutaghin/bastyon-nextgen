# v0.51.0 - Wi-Fi file transfers and NextGen Compatible for Windows

Your phone can now open an IPFS link by fetching the file directly from a computer on the same Wi-Fi network. Windows users can also choose an installer with a built-in browser engine.

## Files over Wi-Fi

- Update Bastyon on both devices. Keep the IPFS module running on the computer and open the link on your phone. Direct transfers require local network access. IPFS is unavailable when Tor is on.
- The phone searches nearby devices and IPFS in parallel. Each block is verified against its CID. Private files travel encrypted and are decrypted on the receiving device.
- Downloads show the current stage, nearby devices, IPFS sources, bytes transferred and average speed.
- On the computer, select "Check sharing" in "My files". In Orbit, open the file menu. This checks whether all blocks are available locally and whether local network discovery is enabled.

## Desktop startup

- If WebView2 prevents the standard app from starting, try Bastyon NextGen Compatible for Windows 10 or 11 x64. It includes WebView2. Both versions use the same profile and settings.
- Added startup troubleshooting tips and clarified the system requirements for Linux and macOS.

## Chats and reading

- Orbit now shows compact sent and read check marks in the chat list and conversations.
- Desktop chat sign-in diagnostics give more detail about network failures.
- On Android, use "Select to end" in a post or article to extend the selection without including tags or comments.
- Fixed Android screen rotation handling that could leave part of a full-screen video blank.
