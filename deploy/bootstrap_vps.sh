#!/usr/bin/env bash
set -euo pipefail

if [[ $EUID != 0 || $# != 1 ]]; then
    echo "Usage (as root on the VPS): bash bootstrap_vps.sh /path/to/deploy.pub" >&2
    exit 1
fi
public_key=$1
ssh-keygen -l -f "$public_key" >/dev/null
source /etc/os-release
if [[ $ID != ubuntu || $VERSION_ID != 24.04 || $(dpkg --print-architecture) != arm64 ]]; then
    echo "Use Ubuntu 24.04 arm64." >&2
    exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl ufw rsync cron unattended-upgrades
install -d -m 0755 /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod 0644 /etc/apt/keyrings/docker.asc
cat > /etc/apt/sources.list.d/docker.sources <<'APT'
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: noble
Components: stable
Architectures: arm64
Signed-By: /etc/apt/keyrings/docker.asc
APT
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker cron

# The Docker group can administer the VPS. Use a dedicated SSH key for this account.
id deploy >/dev/null 2>&1 || useradd --create-home --shell /bin/bash deploy
usermod -aG docker deploy
deploy_home=$(getent passwd deploy | cut -d: -f6)
deploy_group=$(id -gn deploy)
install -d -o deploy -g "$deploy_group" -m 0700 "$deploy_home/.ssh"
authorized_keys="$deploy_home/.ssh/authorized_keys"
touch "$authorized_keys"
chown deploy:"$deploy_group" "$authorized_keys"
chmod 0600 "$authorized_keys"
while IFS= read -r line || [[ -n $line ]]; do
    [[ -z $line ]] && continue
    if ! grep -Fxq -- "$line" "$authorized_keys"; then
        printf '\n%s\n' "$line" >> "$authorized_keys"
    fi
done < "$public_key"

install -d -m 0755 /opt/bf
install -d -o deploy -g "$deploy_group" -m 0755 /opt/bf/prod /opt/bf/assets /opt/bf/balance
install -d -o deploy -g "$deploy_group" -m 0700 /opt/bf/prod/tls /opt/bf/backups

# On a fresh host, this snippet sorts before cloud-init's SSH settings.
cat > /etc/ssh/sshd_config.d/00-bf-hardening.conf <<'SSH'
PermitRootLogin no
PubkeyAuthentication yes
PasswordAuthentication no
KbdInteractiveAuthentication no
AuthenticationMethods publickey
SSH
/usr/sbin/sshd -t
effective=$(/usr/sbin/sshd -T)
for setting in 'port 22' 'permitrootlogin no' 'pubkeyauthentication yes' \
    'passwordauthentication no' 'kbdinteractiveauthentication no' 'authenticationmethods publickey'; do
    if ! grep -Fxq "$setting" <<< "$effective"; then
        echo "Resolve the existing sshd override for: $setting" >&2
        exit 1
    fi
done

# Caddy is the only Compose service publishing Docker ports.
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
systemctl reload ssh

cat > /etc/apt/apt.conf.d/20auto-upgrades <<'APT'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT
systemctl enable --now apt-daily.timer apt-daily-upgrade.timer
echo "Open a second SSH session as deploy before closing this root session."
