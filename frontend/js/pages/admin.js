// Admin page: create accounts, change role, disable/enable, reset password; read the audit log.
// The backend refuses all of this for non-admins (403); this page is only linked for admins.
import * as api from "../api.js";
import { esc } from "../util.js";
import * as profileForm from "../components/profile-form.js";

const $ = (id) => document.getElementById(id);
let me = null;
let roles = ["doctor", "radiologist", "admin"];
const when = (t) => (t ? esc(t.replace("T", " ").slice(0, 16)) : "—");

function flash(el, text, kind = "error") {
  $(el).innerHTML = text ? `<div class="${kind === "ok" ? "ok-msg" : "error"}">${text}</div>` : "";
}

async function loadUsers() {
  const data = await api.listUsers();
  roles = data.roles;
  $("userRows").innerHTML = data.users.map((u) => `<tr class="${u.active ? "" : "inactive"}" data-id="${u.id}">
    <td><b>${esc(u.full_name)}</b>${u.id === me?.id ? ' <span class="dim">(you)</span>' : ""}
      ${profileForm.summary(u) ? `<div class="dim" style="font-size:.78rem">${profileForm.summary(u)}</div>` : ""}</td>
    <td>${esc(u.username)}</td>
    <td><select class="inline" data-act="role">${roles.map((r) => `<option ${r === u.role ? "selected" : ""}>${r}</option>`).join("")}</select></td>
    <td>${u.active ? (u.must_change_password ? '<span class="dim">temporary password</span>' : "active") : "disabled"}</td>
    <td class="dim">${when(u.last_login)}</td>
    <td style="text-align:right;white-space:nowrap">
      <button class="btn btn-sm" data-act="edit">Edit</button>
      <button class="btn btn-sm" data-act="reset">Reset password</button>
      <button class="btn btn-sm" data-act="toggle">${u.active ? "Disable" : "Enable"}</button></td></tr>`).join("");

  const byId = Object.fromEntries(data.users.map((u) => [u.id, u]));
  $("userRows").querySelectorAll("tr[data-id]").forEach((tr) => {
    const id = Number(tr.dataset.id);
    const name = tr.querySelector("b").textContent;
    tr.querySelector('[data-act="edit"]').addEventListener("click", () => openEditor(byId[id]));
    tr.querySelector('[data-act="role"]').addEventListener("change", (e) =>
      act(() => api.updateUser(id, { role: e.target.value }), `${name} is now ${e.target.value}.`));
    tr.querySelector('[data-act="toggle"]').addEventListener("click", (e) => {
      const enable = e.target.textContent === "Enable";
      if (!enable && !confirm(`Disable ${name}? They are logged out at once and cannot log in until enabled again.`)) return;
      act(() => api.updateUser(id, { active: enable }), `${name} ${enable ? "enabled" : "disabled"}.`);
    });
    tr.querySelector('[data-act="reset"]').addEventListener("click", async () => {
      if (!confirm(`Reset the password of ${name}? Their current password stops working and they are logged out.`)) return;
      try {
        const { temporary_password } = await api.resetPassword(id);
        flash("newUserMsg", `New temporary password for <b>${esc(name)}</b>: <span class="temp-pw">${esc(temporary_password)}</span>
          <br><span class="hint">Shown only now. They must change it at their next login.</span>`, "ok");
        $("newUserMsg").scrollIntoView({ behavior: "smooth", block: "center" });
        await refresh();
      } catch (e) { $("usersMsg").textContent = e.message; }
    });
  });
}

/** The "Edit account" dialog: name and every profile field. */
function openEditor(user) {
  const dlg = $("editDialog");
  $("editTitle").textContent = user.full_name;
  $("editMeta").textContent = `${user.username} · ${user.role}`;
  $("editFields").innerHTML = profileForm.render(user, { editable: new Set(profileForm.FIELDS.map((f) => f[0])) });
  $("editMsg").innerHTML = "";
  dlg.showModal();
  $("editForm").onsubmit = async (e) => {
    e.preventDefault();
    const changes = profileForm.read($("editFields"), user);
    if (!changes.full_name && !Object.keys(changes.profile).length) { dlg.close(); return; }
    const btn = $("editSave");
    btn.disabled = true;
    try {
      await api.updateUser(user.id, changes);
      dlg.close();
      $("usersMsg").textContent = `${changes.full_name || user.full_name}: details saved.`;
      await refresh();
    } catch (err) {
      $("editMsg").innerHTML = `<div class="error">${esc(err.message)}</div>`;
    } finally { btn.disabled = false; }
  };
}

async function act(fn, done) {
  try {
    await fn();
    $("usersMsg").textContent = done;
  } catch (e) {
    $("usersMsg").textContent = e.message;
  }
  await refresh();
}

async function loadAudit() {
  const { entries } = await api.auditLog({ limit: 300, action: $("auditAction").value });
  $("auditRows").innerHTML = entries.length ? entries.map((e) => `<tr>
    <td class="dim" style="white-space:nowrap">${when(e.at)}</td>
    <td>${esc(e.username || "—")}</td>
    <td><code>${esc(e.action)}</code></td>
    <td>${e.case_id ? `#${e.case_id}` : ""}</td>
    <td class="dim">${esc(e.detail || "")}</td>
    <td class="dim">${esc(e.ip || "")}</td></tr>`).join("")
    : '<tr><td colspan="6" class="muted">No entries.</td></tr>';
}

const refresh = () => Promise.all([loadUsers(), loadAudit()]);

$("newUser").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector("button");
  btn.disabled = true;
  try {
    const { user, temporary_password } = await api.createUser($("nu-username").value, $("nu-name").value, $("nu-role").value);
    flash("newUserMsg", `Account <b>${esc(user.username)}</b> (${esc(user.role)}) created. Temporary password:
      <span class="temp-pw">${esc(temporary_password)}</span><br><span class="hint">Shown only now. Give it to ${esc(user.full_name)};
      they must choose their own password at first login.</span>`, "ok");
    e.target.reset();
    await refresh();
  } catch (err) {
    flash("newUserMsg", esc(err.message));
  } finally { btn.disabled = false; }
});
$("auditAction").addEventListener("change", loadAudit);
$("auditRefresh").addEventListener("click", loadAudit);

(async () => {
  try {
    me = (await api.authStatus()).user;
    if (new URLSearchParams(location.search).has("welcome")) {
      flash("newUserMsg", `Welcome, ${esc(me.full_name)}. Admins manage accounts and do not see patient cases:
        create a <b>doctor</b> account (also for yourself, if you treat patients) and a <b>radiologist</b> account below.`, "ok");
    }
    if (me && me.role !== "admin") {
      document.querySelector("main").innerHTML = '<div class="card"><div class="error">Only administrators can open this page.</div></div>';
      return;
    }
    await refresh();
  } catch (e) {
    $("userRows").innerHTML = `<tr><td colspan="6"><div class="error">${esc(e.message)}</div></td></tr>`;
  }
})();
