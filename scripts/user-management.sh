#!/bin/bash
# =============================================================================
# user-management.sh
# Executed on first boot via EC2 UserData (cloud-init) on RHEL 9.4
# =============================================================================
set -euo pipefail

LOG_FILE="/var/log/user-management.log"
exec >> "${LOG_FILE}" 2>&1

echo "=============================================="
echo "User Management Script Started: $(date)"
echo "=============================================="

# ─── System Update ─────────────────────────────────────────────────────────
echo "[1/5] Updating system packages..."
yum update -y

# ─── Install Useful Packages ────────────────────────────────────────────────
echo "[2/5] Installing base packages..."
yum install -y \
  git \
  curl \
  wget \
  vim \
  net-tools \
  bash-completion

# ─── Helper Functions ───────────────────────────────────────────────────────
create_user() {
  local username="$1"
  local comment="$2"

  if id "${username}" &>/dev/null; then
    echo "  [INFO] User '${username}' already exists — skipping creation."
  else
    useradd \
      --create-home \
      --shell /bin/bash \
      --comment "${comment}" \
      "${username}"
    echo "  [OK] User '${username}' created."
  fi
}

add_to_wheel() {
  local username="$1"
  usermod -aG wheel "${username}"
  echo "  [OK] User '${username}' added to wheel (sudo) group."
}

set_password() {
  local username="$1"
  local password="$2"
  echo "${username}:${password}" | chpasswd
  # Force password change on first login
  chage -d 0 "${username}"
  echo "  [OK] Password set for '${username}' — must change on first login."
}

setup_ssh_dir() {
  local username="$1"
  local home_dir
  home_dir=$(eval echo "~${username}")

  mkdir -p "${home_dir}/.ssh"
  chmod 700 "${home_dir}/.ssh"
  touch "${home_dir}/.ssh/authorized_keys"
  chmod 600 "${home_dir}/.ssh/authorized_keys"
  chown -R "${username}:${username}" "${home_dir}/.ssh"
  echo "  [OK] SSH directory configured for '${username}'."
  echo "  [NOTE] Add your public key to: ${home_dir}/.ssh/authorized_keys"
}

# ─── Create Users ──────────────────────────────────────────────────────────
echo "[3/5] Creating users..."

# appuser — Application service account with sudo access
create_user "appuser" "Application Service User"
add_to_wheel "appuser"
set_password "appuser" "ChangeMe@AppUser2026!"
setup_ssh_dir "appuser"

# devuser — Developer account with sudo access
create_user "devuser" "Developer User"
add_to_wheel "devuser"
set_password "devuser" "ChangeMe@DevUser2026!"
setup_ssh_dir "devuser"

# ─── Configure sudo ─────────────────────────────────────────────────────────
echo "[4/5] Verifying sudo configuration..."
# Ensure the wheel group is enabled in sudoers (enabled by default on RHEL)
if grep -q "^%wheel" /etc/sudoers; then
  echo "  [OK] wheel group sudo access is already enabled."
else
  echo "%wheel  ALL=(ALL)  ALL" >> /etc/sudoers
  echo "  [OK] wheel group sudo access enabled."
fi

# ─── Summary ────────────────────────────────────────────────────────────────
echo "[5/5] User management summary:"
echo "----------------------------------------------"
for user in appuser devuser; do
  echo "  User: ${user}"
  echo "    UID: $(id -u ${user})"
  echo "    Groups: $(id -Gn ${user})"
  echo "    Home: $(eval echo ~${user})"
  echo "    Shell: $(getent passwd ${user} | cut -d: -f7)"
done
echo "----------------------------------------------"

echo "=============================================="
echo "User Management Script Completed: $(date)"
echo "=============================================="
