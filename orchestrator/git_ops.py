"""Git helpers that enforce where each agent is allowed to touch files."""
import subprocess


def _run(args, cwd):
    result = subprocess.run(
        ["git"] + args, cwd=str(cwd), capture_output=True, text=True, encoding="utf-8", errors="replace"
    )
    return result.returncode, result.stdout.strip(), result.stderr.strip()


def current_branch(repo):
    _, out, _ = _run(["rev-parse", "--abbrev-ref", "HEAD"], repo)
    return out


def create_branch(repo, branch, base="main"):
    _run(["checkout", base], repo)
    code, out, err = _run(["checkout", "-b", branch], repo)
    if code != 0:
        # branch may already exist from a previous attempt at this case
        _run(["checkout", branch], repo)
    return branch


def changed_files(repo):
    """Files changed in the working tree relative to HEAD, staged or not, plus untracked."""
    _, out, _ = _run(["status", "--porcelain"], repo)
    files = []
    for line in out.splitlines():
        if not line.strip():
            continue
        path = line[3:].strip()
        if " -> " in path:
            path = path.split(" -> ")[-1]
        files.append(path.replace("\\", "/"))
    return files


def changed_files_with_status(repo):
    """Returns [(status_code, path)], where status_code '??' means new/untracked."""
    _, out, _ = _run(["status", "--porcelain"], repo)
    results = []
    for line in out.splitlines():
        if not line.strip():
            continue
        status = line[:2]
        path = line[3:].strip()
        if " -> " in path:
            path = path.split(" -> ")[-1]
        results.append((status, path.replace("\\", "/")))
    return results


def discard_changes(repo, paths=None):
    if paths:
        for p in paths:
            _run(["checkout", "--", p], repo)
            _run(["clean", "-fd", "--", p], repo)
    else:
        _run(["checkout", "--", "."], repo)
        _run(["clean", "-fd"], repo)


def stage_and_commit(repo, message, pathspec=".", author_name="Designing Loops", author_email="loop@example.local"):
    _run(["add", "-A", "--", pathspec], repo)
    code, out, err = _run(
        ["-c", f"user.name={author_name}", "-c", f"user.email={author_email}", "commit", "-m", message],
        repo,
    )
    return code == 0, out or err


def merge_into(repo, branch, target="main"):
    _run(["checkout", target], repo)
    code, out, err = _run(["merge", "--no-ff", branch, "-m", f"Merge {branch} into {target}"], repo)
    return code == 0, out or err


def diff_patch(repo, pathspec="."):
    _, out, _ = _run(["diff", "HEAD", "--", pathspec], repo)
    return out
