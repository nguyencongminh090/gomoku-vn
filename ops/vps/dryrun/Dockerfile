# F530 dry-run target: a bare Ubuntu 24.04 with sshd (stands in for a fresh VPS; no systemd).
FROM ubuntu:24.04
RUN apt-get update -qq && apt-get install -y -qq openssh-server >/dev/null && printf "[safe]\n\tdirectory = *\n" > /etc/gitconfig && mkdir -p /run/sshd /root/.ssh && chmod 700 /root/.ssh
COPY id.pub /root/.ssh/authorized_keys
CMD ["/usr/sbin/sshd", "-D", "-e"]
