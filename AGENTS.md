# AGENTS.md — Instructions for AI Coding Agents

## OneDev CI/CD, Issues & Pull Requests
Whenever your task involves OneDev CI/CD (`.onedev-buildspec.yml`), checking or fixing builds, uploading release artifacts, reading/updating issues, or managing pull requests:
- **Read [`ONEDEV_WORKFLOW_PLAYBOOK.md`](./ONEDEV_WORKFLOW_PLAYBOOK.md) first.**
- Always validate `.onedev-buildspec.yml` with `tod build check-spec` before committing.
- After pushing or running a build, actively monitor the build with `tod build list` and `tod build get-log <build-number>` until it reaches `"status": "SUCCESSFUL"`.
