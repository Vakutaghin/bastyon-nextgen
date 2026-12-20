//! Serial port abstraction using libc termios.
//!
//! Provides raw serial I/O without external crate dependencies.

use std::io;
use std::os::unix::io::{AsRawFd, FromRawFd, RawFd};

/// Serial port parity setting.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Parity {
    None,
    Even,
    Odd,
}

/// Configuration for a serial port.
#[derive(Debug, Clone)]
pub struct SerialConfig {
    pub path: String,
    pub baud: u32,
    pub data_bits: u8,
    pub parity: Parity,
    pub stop_bits: u8,
}

impl Default for SerialConfig {
    fn default() -> Self {
        SerialConfig {
            path: String::new(),
            baud: 9600,
            data_bits: 8,
            parity: Parity::None,
            stop_bits: 1,
        }
    }
}

/// A serial port backed by a file descriptor.
pub struct SerialPort {
    fd: RawFd,
}

impl SerialPort {
    /// Wrap a pre-opened file descriptor (e.g. from a USB bridge socketpair).
    /// No termios configuration is applied — the fd is used as-is.
    pub fn from_raw_fd(fd: RawFd) -> Self {
        SerialPort { fd }
    }

    /// Open and configure a serial port.
    pub fn open(config: &SerialConfig) -> io::Result<Self> {
        let c_path = std::ffi::CString::new(config.path.as_str())
            .map_err(|_| io::Error::new(io::ErrorKind::InvalidInput, "invalid path"))?;

        // Bastyon: reject unsupported rates before opening the device.
        let speed = baud_to_speed(config.baud)?;
        let fd = unsafe {
            libc::open(
                c_path.as_ptr(),
                libc::O_RDWR | libc::O_NOCTTY | libc::O_NONBLOCK,
            )
        };
        if fd < 0 {
            return Err(io::Error::last_os_error());
        }

        // Configure termios
        let mut termios: libc::termios = unsafe { std::mem::zeroed() };
        if unsafe { libc::tcgetattr(fd, &mut termios) } != 0 {
            unsafe { libc::close(fd) };
            return Err(io::Error::last_os_error());
        }

        // cfmakeraw equivalent
        termios.c_iflag &= !(libc::IGNBRK
            | libc::BRKINT
            | libc::PARMRK
            | libc::ISTRIP
            | libc::INLCR
            | libc::IGNCR
            | libc::ICRNL
            | libc::IXON);
        termios.c_oflag &= !libc::OPOST;
        termios.c_lflag &= !(libc::ECHO | libc::ECHONL | libc::ICANON | libc::ISIG | libc::IEXTEN);
        termios.c_cflag &= !(libc::CSIZE | libc::PARENB);
        termios.c_cflag |= libc::CS8;

        // Data bits
        termios.c_cflag &= !libc::CSIZE;
        termios.c_cflag |= match config.data_bits {
            5 => libc::CS5,
            6 => libc::CS6,
            7 => libc::CS7,
            _ => libc::CS8,
        };

        // Parity
        match config.parity {
            Parity::None => {
                termios.c_cflag &= !libc::PARENB;
            }
            Parity::Even => {
                termios.c_cflag |= libc::PARENB;
                termios.c_cflag &= !libc::PARODD;
            }
            Parity::Odd => {
                termios.c_cflag |= libc::PARENB;
                termios.c_cflag |= libc::PARODD;
            }
        }

        // Stop bits
        if config.stop_bits == 2 {
            termios.c_cflag |= libc::CSTOPB;
        } else {
            termios.c_cflag &= !libc::CSTOPB;
        }

        // Disable flow control and hangup-on-close (HUPCL drops DTR on
        // close, which resets devices that wire DTR to RST like Heltec V3).
        termios.c_cflag |= libc::CLOCAL | libc::CREAD;
        termios.c_cflag &= !(libc::CRTSCTS | libc::HUPCL);
        termios.c_iflag &= !(libc::IXON | libc::IXOFF | libc::IXANY);

        // Baud rate
        unsafe {
            libc::cfsetispeed(&mut termios, speed);
            libc::cfsetospeed(&mut termios, speed);
        }

        // Blocking read with VMIN=1, VTIME=0
        termios.c_cc[libc::VMIN] = 1;
        termios.c_cc[libc::VTIME] = 0;

        if unsafe { libc::tcsetattr(fd, libc::TCSANOW, &termios) } != 0 {
            unsafe { libc::close(fd) };
            return Err(io::Error::last_os_error());
        }

        // Clear O_NONBLOCK for blocking reads
        let flags = unsafe { libc::fcntl(fd, libc::F_GETFL) };
        if flags < 0 {
            unsafe { libc::close(fd) };
            return Err(io::Error::last_os_error());
        }
        if unsafe { libc::fcntl(fd, libc::F_SETFL, flags & !libc::O_NONBLOCK) } < 0 {
            unsafe { libc::close(fd) };
            return Err(io::Error::last_os_error());
        }

        Ok(SerialPort { fd })
    }

    /// Get the raw fd.
    pub fn as_raw_fd(&self) -> RawFd {
        self.fd
    }

    /// Get a Read handle (File wrapping a dup'd fd).
    pub fn reader(&self) -> io::Result<std::fs::File> {
        let new_fd = unsafe { libc::dup(self.fd) };
        if new_fd < 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(unsafe { std::fs::File::from_raw_fd(new_fd) })
    }

    /// Get a Write handle (File wrapping a dup'd fd).
    pub fn writer(&self) -> io::Result<std::fs::File> {
        let new_fd = unsafe { libc::dup(self.fd) };
        if new_fd < 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(unsafe { std::fs::File::from_raw_fd(new_fd) })
    }
}

impl AsRawFd for SerialPort {
    fn as_raw_fd(&self) -> RawFd {
        self.fd
    }
}

impl Drop for SerialPort {
    fn drop(&mut self) {
        unsafe {
            libc::close(self.fd);
        }
    }
}

/// Map baud rate u32 to libc speed_t constant.
fn baud_to_speed(baud: u32) -> io::Result<libc::speed_t> {
    match baud {
        0 => Ok(libc::B0),
        50 => Ok(libc::B50),
        75 => Ok(libc::B75),
        110 => Ok(libc::B110),
        134 => Ok(libc::B134),
        150 => Ok(libc::B150),
        200 => Ok(libc::B200),
        300 => Ok(libc::B300),
        600 => Ok(libc::B600),
        1200 => Ok(libc::B1200),
        1800 => Ok(libc::B1800),
        2400 => Ok(libc::B2400),
        4800 => Ok(libc::B4800),
        9600 => Ok(libc::B9600),
        19200 => Ok(libc::B19200),
        38400 => Ok(libc::B38400),
        57600 => Ok(libc::B57600),
        115200 => Ok(libc::B115200),
        230400 => Ok(libc::B230400),
        #[cfg(target_os = "linux")]
        460800 => Ok(libc::B460800),
        #[cfg(target_os = "linux")]
        500000 => Ok(libc::B500000),
        #[cfg(target_os = "linux")]
        576000 => Ok(libc::B576000),
        #[cfg(target_os = "linux")]
        921600 => Ok(libc::B921600),
        #[cfg(target_os = "linux")]
        1000000 => Ok(libc::B1000000),
        #[cfg(target_os = "linux")]
        1152000 => Ok(libc::B1152000),
        #[cfg(target_os = "linux")]
        1500000 => Ok(libc::B1500000),
        #[cfg(target_os = "linux")]
        2000000 => Ok(libc::B2000000),
        #[cfg(target_os = "linux")]
        2500000 => Ok(libc::B2500000),
        #[cfg(target_os = "linux")]
        3000000 => Ok(libc::B3000000),
        #[cfg(target_os = "linux")]
        3500000 => Ok(libc::B3500000),
        #[cfg(target_os = "linux")]
        4000000 => Ok(libc::B4000000),
        _ => Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            format!("unsupported baud rate: {}", baud),
        )),
    }
}

/// Create a pseudo-terminal pair for testing. Returns (master_fd, slave_fd).
///
/// The master and slave are configured for raw mode to avoid terminal processing.
#[cfg(test)]
pub fn open_pty_pair() -> io::Result<(RawFd, RawFd)> {
    let mut master: RawFd = -1;
    let mut slave: RawFd = -1;
    let ret = unsafe {
        libc::openpty(
            &mut master,
            &mut slave,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    };
    if ret != 0 {
        return Err(io::Error::last_os_error());
    }

    // Set both sides to raw mode to avoid terminal character processing
    for fd in [master, slave] {
        let mut termios: libc::termios = unsafe { std::mem::zeroed() };
        unsafe { libc::tcgetattr(fd, &mut termios) };
        // cfmakeraw equivalent
        termios.c_iflag &= !(libc::IGNBRK
            | libc::BRKINT
            | libc::PARMRK
            | libc::ISTRIP
            | libc::INLCR
            | libc::IGNCR
            | libc::ICRNL
            | libc::IXON);
        termios.c_oflag &= !libc::OPOST;
        termios.c_lflag &= !(libc::ECHO | libc::ECHONL | libc::ICANON | libc::ISIG | libc::IEXTEN);
        termios.c_cflag &= !(libc::CSIZE | libc::PARENB);
        termios.c_cflag |= libc::CS8;
        termios.c_cc[libc::VMIN] = 1;
        termios.c_cc[libc::VTIME] = 0;
        unsafe { libc::tcsetattr(fd, libc::TCSANOW, &termios) };
    }

    Ok((master, slave))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};

    #[test]
    fn open_pty_pair_works() {
        let (master, slave) = open_pty_pair().unwrap();
        assert!(master >= 0);
        assert!(slave >= 0);
        unsafe {
            libc::close(master);
            libc::close(slave);
        }
    }

    #[test]
    fn write_read_roundtrip() {
        let (master, slave) = open_pty_pair().unwrap();

        let mut master_file = unsafe { std::fs::File::from_raw_fd(master) };
        let mut slave_file = unsafe { std::fs::File::from_raw_fd(slave) };

        let data = b"hello serial";
        master_file.write_all(data).unwrap();
        master_file.flush().unwrap();

        // Poll with timeout to avoid blocking forever
        let mut pfd = libc::pollfd {
            fd: slave,
            events: libc::POLLIN,
            revents: 0,
        };
        let ret = unsafe { libc::poll(&mut pfd, 1, 2000) };
        assert!(ret > 0, "should have data available on slave");

        let mut buf = [0u8; 64];
        let n = slave_file.read(&mut buf).unwrap();
        assert_eq!(&buf[..n], data);
    }

    #[test]
    fn config_baud_rates() {
        // Bastyon: check the platform mapping, including Linux-only speeds.
        for (baud, expected) in [
            (9600, libc::B9600),
            (19200, libc::B19200),
            (38400, libc::B38400),
            (57600, libc::B57600),
            (115200, libc::B115200),
            (230400, libc::B230400),
            #[cfg(target_os = "linux")]
            (460800, libc::B460800),
            #[cfg(target_os = "linux")]
            (921600, libc::B921600),
        ] {
            assert_eq!(baud_to_speed(baud).unwrap(), expected);
        }
        #[cfg(not(target_os = "linux"))]
        for baud in [460800, 921600] {
            assert_eq!(
                baud_to_speed(baud).unwrap_err().kind(),
                io::ErrorKind::InvalidInput
            );
        }
    }

    #[test]
    fn unsupported_baud_is_rejected_before_open() {
        let config = SerialConfig {
            baud: 12345,
            ..Default::default()
        };
        assert_eq!(
            SerialPort::open(&config).err().unwrap().kind(),
            io::ErrorKind::InvalidInput
        );
    }

    #[test]
    fn configures_private_pty() {
        // Bastyon: keep both ends alive until the configured port is closed.
        let (master, slave) = open_pty_pair().unwrap();
        let _master = unsafe { std::fs::File::from_raw_fd(master) };
        let slave = unsafe { std::fs::File::from_raw_fd(slave) };
        let mut path = [0u8; 256];
        assert_eq!(
            unsafe { libc::ttyname_r(slave.as_raw_fd(), path.as_mut_ptr().cast(), path.len()) },
            0
        );
        let config = SerialConfig {
            path: std::ffi::CStr::from_bytes_until_nul(&path)
                .unwrap()
                .to_str()
                .unwrap()
                .into(),
            baud: 115200,
            ..Default::default()
        };
        let port = SerialPort::open(&config).unwrap();
        let mut attr = unsafe { std::mem::zeroed() };
        assert_eq!(unsafe { libc::tcgetattr(port.as_raw_fd(), &mut attr) }, 0);
        assert_eq!(unsafe { libc::cfgetispeed(&attr) }, libc::B115200);
        assert_eq!(unsafe { libc::cfgetospeed(&attr) }, libc::B115200);
    }

    #[test]
    fn from_raw_fd_works() {
        let (master, slave) = open_pty_pair().unwrap();

        let port = SerialPort::from_raw_fd(slave);
        let mut writer = port.writer().unwrap();
        let mut reader_file = unsafe { std::fs::File::from_raw_fd(master) };

        let data = b"from_raw_fd test";
        writer.write_all(data).unwrap();
        writer.flush().unwrap();

        let mut pfd = libc::pollfd {
            fd: master,
            events: libc::POLLIN,
            revents: 0,
        };
        let ret = unsafe { libc::poll(&mut pfd, 1, 2000) };
        assert!(ret > 0, "should have data available");

        let mut buf = [0u8; 64];
        let n = reader_file.read(&mut buf).unwrap();
        assert_eq!(&buf[..n], data);
    }

    #[test]
    fn invalid_path_fails() {
        let config = SerialConfig {
            path: "/dev/nonexistent_serial_port_xyz".into(),
            ..Default::default()
        };
        let result = SerialPort::open(&config);
        assert!(result.is_err());
    }
}
