"""Read the local Cursor CLI's built-in usage page, never a chat prompt."""
import contextlib, fcntl, json, os, pty, re, select, signal, struct, subprocess, sys, tempfile, termios, time
from pathlib import Path

def query(directory):
    env = {k: os.environ[k] for k in ('HOME','USER','SHELL','TMPDIR','PATH','LANG') if k in os.environ}
    env.update(TERM='xterm-256color', NO_OPEN_BROWSER='1', GIT_ALLOW_PROTOCOL='file', npm_config_offline='true', npm_config_yes='false')
    master, slave = pty.openpty()
    fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack('HHHH',36,100,0,0))
    # --trust only applies to a new, private, empty directory. Never use the workspace.
    proc = subprocess.Popen([sys.argv[1],'--trust','--mode','ask'],
                            cwd=directory, env=env, stdin=slave, stdout=slave, stderr=slave, start_new_session=True)
    os.close(slave)
    try:
        stage = 0
        buf = b''
        until = time.monotonic() + 23
        while time.monotonic() < until and proc.poll() is None:
            if not select.select([master], [], [], 0.3)[0]:
                continue
            part = os.read(master,65536)
            if not part:
                break
            buf = (buf + part)[-131072:]
            text = re.sub(r'\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-?]*[ -/]*[@-~]', '', buf.decode('utf8','ignore'))
            if stage == 0 and 'Plan, search, build anything' in text and 'Ask (shift+tab' in text:
                while termios.tcgetattr(master)[3] & (termios.ECHO | termios.ICANON):
                    if time.monotonic() >= until:
                        raise SystemExit(2)
                    # Drain startup output while the CLI switches to raw input.
                    # On macOS a pending terminal write can delay this transition.
                    if select.select([master], [], [], 0.1)[0] and not os.read(master, 65536):
                        raise SystemExit(2)
                time.sleep(0.25)
                os.write(master, b'/usage')
                stage, buf = 1, b''
            elif stage == 1 and re.search(r'→\s*/usage\s+Show plan and on-demand usage', text):
                # Only accept the exact built-in command after its completion is selected.
                os.write(master, b'\r')
                stage, buf = 2, b''
            elif stage == 2:
                if 'Esc to close' in text and 'Included' in text:
                    print('\n'.join(line.strip() for line in text.splitlines()
                        if re.match(r'^\s*(?:Usage •|Included\s|Auto\s+\d|API\s|On-Demand\s)',line)))
                    return
                if 'Failed to load usage data' in text or 'not available for this plan' in text:
                    break
        raise SystemExit(2)
    finally:
        os.close(master)
        with contextlib.suppress(ProcessLookupError):
            os.killpg(proc.pid,signal.SIGTERM)
        try:
            proc.wait(timeout=1)
        except subprocess.TimeoutExpired:
            with contextlib.suppress(ProcessLookupError):
                os.killpg(proc.pid,signal.SIGKILL)
            proc.wait()

def stop(*args):
    raise SystemExit(2)

signal.signal(signal.SIGTERM,stop)
with tempfile.TemporaryDirectory(prefix='vichat-usage-') as temp:
    root = Path(temp).resolve()
    try:
        query(root)
    finally:
        # Remove only the marker created for this disposable directory.
        projects = Path.home()/'.cursor/projects'
        marker = projects/re.sub('[^a-zA-Z0-9]+', '-', str(root).strip('/')).strip('-')/'.workspace-trusted'
        with contextlib.suppress(OSError,ValueError):
            if not marker.parent.is_symlink() and not marker.is_symlink():
                info = json.loads(marker.read_text())
                if info.get('workspacePath') == str(root) and info.get('trustMethod') == 'cli-flag':
                    marker.unlink()
                    # The CLI may have created per-workspace caches in this throwaway project.
                    for name in ('repo.json', 'worker.log', 'mcp-auth.json'):
                        (marker.parent/name).unlink(missing_ok=True)
                    marker.parent.rmdir()
