export async function installAbout($, app, runtime, installUpdate) {
  const about = $('about');
  const button = $('about-button');
  const action = $('update-action');
  const cancel = $('update-cancel');
  const status = $('update-status');
  const notes = $('update-notes');
  const progress = $('update-progress');
  let info;
  let release;
  let nextAction = check;

  function show(message, label, handler, failed = false) {
    status.textContent = message;
    status.toggleAttribute('data-error', failed);
    action.textContent = label;
    action.disabled = !handler;
    nextAction = handler;
  }

  const fail = (error, retry) => show(error?.message || String(error), '重试', retry, true);
  const downloadLabel = () => info.installed ? '下载更新' : '下载便携版';
  const offerDownload = (message) => show(message, downloadLabel(), download);

  async function check() {
    notes.hidden = true;
    show('正在检查 GitHub 发布版本…', '检查中', null);
    try {
      release = await app.CheckUpdate();
      if (release.state === 'current') {
        show('当前已是最新版本。', '检查更新', check);
      } else if (release.state === 'unpublished') {
        show('GitHub 暂无可用的正式发布。', '检查更新', check);
      } else if (release.state === 'missing') {
        show(`发现 v${release.version}，该版本暂无对应的 Windows x64 下载文件。`, '检查更新', check);
      } else {
        notes.textContent = release.notes || '';
        notes.hidden = !release.notes;
        offerDownload(`发现 v${release.version} · ${(release.size / 1048576).toFixed(1)} MiB`);
      }
    } catch (error) { fail(error, check); }
  }

  async function download() {
    show('正在下载更新 · 0%', '下载中', null);
    progress.value = 0;
    progress.hidden = false;
    cancel.disabled = false;
    cancel.hidden = false;
    try {
      if (!await app.DownloadUpdate()) {
        offerDownload('下载已取消。');
        return;
      }
      if (info.installed) {
        show('已下载并校验。安装时将关闭并重新打开 MdReader。', '安装并重启', install);
      } else {
        show('便携版已下载并校验。关闭当前程序后即可替换 EXE。', '打开下载目录', openFolder);
      }
    } catch (error) { fail(error, download); }
    finally {
      cancel.hidden = true;
      progress.hidden = true;
    }
  }

  async function install() {
    about.close();
    try {
      if (await installUpdate()) return;
      show('已下载并校验。可随时安装更新。', '安装并重启', install);
    } catch (error) {
      show(`${error?.message || error} 可重新下载后再试。`, '重新下载', download, true);
    }
    if (!about.open) about.showModal();
  }

  async function openFolder() {
    try { await app.OpenUpdateFolder(); }
    catch (error) { fail(error, openFolder); }
  }

  try { info = await app.About(); }
  catch (error) { show(error?.message || String(error), '检查更新', null, true); }
  if (info) {
    $('status-version').textContent = info.version ? `v${info.version}` : '';
    $('about-version').textContent = `${info.version ? `v${info.version} · ` : ''}Windows x64 · ${info.installed ? '安装版' : '便携版'}`;
    show('检查 GitHub 上发布的正式版本。', '检查更新', check);
  }
  button.disabled = false;
  button.addEventListener('click', () => { if (!about.open) about.showModal(); });
  action.addEventListener('click', () => nextAction?.());
  cancel.addEventListener('click', async () => {
    cancel.disabled = true;
    try { await app.CancelUpdateDownload(); }
    catch (error) { status.textContent = error?.message || String(error); cancel.disabled = false; }
  });
  $('release-page').addEventListener('click', async () => {
    try { await app.OpenReleasePage(); }
    catch (error) { status.textContent = error?.message || String(error); }
  });
  runtime.EventsOn('mdreader:update-progress', (percent) => {
    if (progress.hidden || cancel.disabled) return;
    progress.value = percent;
    status.textContent = `正在下载更新 · ${percent}%`;
  });
}
