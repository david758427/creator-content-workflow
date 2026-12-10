const shareUrl = document.getElementById('script-share-url');
const shareStatus = document.getElementById('script-share-status');

document.getElementById('copy-script-share').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(shareUrl.value);
    shareStatus.textContent = '已复制只读链接。';
  } catch {
    shareUrl.focus();
    shareUrl.select();
    shareStatus.textContent = '链接已选中，可以手动复制。';
  }
});
