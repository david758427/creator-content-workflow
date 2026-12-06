import { signIn } from "@decentnetwork/beagle-connect";

const button = document.getElementById("beagle-auth-button");
if (button) {
  const status = document.getElementById("beagle-auth-status");
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || "";
  button.addEventListener("click", async () => {
    const popup = window.open("about:blank", "beagle-connect", "width=420,height=560");
    button.disabled = true;
    button.textContent = "等待 Beagle 身份确认…";
    status.textContent = "请在弹出的 Beagle 窗口中确认本网站登录。";
    status.classList.remove("error-text");
    try {
      if (!popup) throw new Error("浏览器拦截了登录弹窗，请允许此网站打开弹窗后重试。");
      const nonceResponse = await fetch("/api/auth/beagle/nonce", { credentials: "same-origin" });
      const nonceResult = await nonceResponse.json();
      if (!nonceResponse.ok) throw new Error(nonceResult.error || "无法开始 Beagle 登录。");
      const proof = await signIn({ nonce: nonceResult.nonce, existingWindow: popup });
      const response = await fetch("/api/auth/beagle", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify(proof),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Beagle 登录失败。");
      status.textContent = "Beagle 身份已验证，正在打开你的专属工作空间…";
      window.location.assign("/");
    } catch (error) {
      if (popup && !popup.closed) popup.close();
      status.textContent = error.message || "登录没有完成，请重试。";
      status.classList.add("error-text");
      button.disabled = false;
      button.textContent = document.querySelector(".bind-beagle-button") ? "绑定 Beagle" : "用 Beagle 注册 / 登录";
    }
  });
}
