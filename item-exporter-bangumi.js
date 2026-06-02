// ==UserScript==
// @name         item-exporter-bangumi
// @version      0.1
// @match        *://bgm.tv/*
// @match        *://bangumi.tv/*
// @match        *://chii.in/*
// ==/UserScript==

(function() {
    'use strict';
    // 检查登录状态
    // Bangumi 在已登录状态下会定义全局变量 CHOBITS_UID 和 CHOBITS_USERNAME
    // 未登录时 CHOBITS_UID 为 0 或 undefined
    if (typeof CHOBITS_UID === 'undefined' || CHOBITS_UID === 0) {
        console.log('[item-exporter-bangumi] 用户未登录，停止执行');
        return;
    }

    // 获取并存储用户名
    var username = (typeof CHOBITS_USERNAME !== 'undefined') ? CHOBITS_USERNAME : null;
    if (!username) {
        console.log('[item-exporter-bangumi] 无法获取用户名，停止执行');
        return;
    }

    console.log('[item-exporter-bangumi] 已登录用户:', username, 'UID:', CHOBITS_UID);

    // 将用户名存储到 localStorage 中以便后续使用
    try {
        localStorage.setItem('bgm_username', username);
        localStorage.setItem('bgm_uid', String(CHOBITS_UID));
    } catch (e) {
        console.warn('[item-exporter-bangumi] 无法存储到 localStorage:', e);
    }

    // 定位页面底部导航栏容器
    var dockUl = document.querySelector('#dock .content ul.clearit');

    if (dockUl) {
        // 在dock栏中插入按钮
        var testLi = document.createElement('li');
        var link = document.createElement('a');
        link.href = 'javascript:void(0);';
        link.className = 'my-custom-dock-btn';
        link.textContent = '测试';

        // 创建 Toast 进度条容器（使用 CSS class）
        var toast = document.createElement('div');
        toast.className = 'bgm-toast';

        var toastTitle = document.createElement('div');
        toastTitle.className = 'bgm-toast__title';
        toastTitle.textContent = '导出进度';

        var toastBarOuter = document.createElement('div');
        toastBarOuter.className = 'bgm-toast__bar';

        var toastBarInner = document.createElement('div');
        toastBarInner.className = 'bgm-toast__bar-inner';

        var toastText = document.createElement('div');
        toastText.className = 'bgm-toast__text';
        toastText.textContent = '0%';

        toastBarOuter.appendChild(toastBarInner);
        toast.appendChild(toastTitle);
        toast.appendChild(toastBarOuter);
        toast.appendChild(toastText);
        document.body.appendChild(toast);

        link.addEventListener('click', function() {
            var storedUsername = localStorage.getItem('bgm_username');
            if (!storedUsername) {
                console.error('[item-exporter-bangumi] 未找到存储的用户名');
                return;
            }

            var baseUrl = 'https://api.bgm.tv/v0/users/' + encodeURIComponent(storedUsername) + '/collections';
            var pageSize = 30;        // API 默认分页大小
            var totalCount = 0;
            var totalPages = 0;
            var allItems = [];         // 累积所有条目的 data 数组
            var currentPage = 0;
            var fetchDelay = 800;     // 页间延迟(ms)，避免风控

            link.textContent = '请求中...';
            link.style.pointerEvents = 'none';

            // 显示 Toast
            toast.classList.add('bgm-toast--visible');
            toastTitle.textContent = '导出进度';
            toastBarInner.style.width = '0%';
            toastText.textContent = '正在获取第 1 页...';

            // 更新 Toast 显示的辅助函数
            function updateToast(page, fetched, total) {
                var pct = total > 0 ? Math.round((fetched / total) * 100) : 0;
                toastBarInner.style.width = pct + '%';
                toastText.textContent = '第 ' + page + '/' + totalPages + ' 页（已获取 ' + fetched + '/' + total + ' 条）';
                link.textContent = pct + '%';
            }

            // 请求单页
            function fetchPage(pageNum) {
                var url = baseUrl + '?offset=' + (pageNum * pageSize) + '&limit=' + pageSize;
                console.log('[item-exporter-bangumi] 请求第 ' + (pageNum + 1) + ' 页:', url);
                return fetch(url, {
                    method: 'GET',
                    headers: {
                        'User-Agent': 'chnaxoeng/item-exporter-bangumi/1.0 (https://github.com/chengdidididi/item-exporter-bangumi)'
                    }
                }).then(function(res) {
                    if (!res.ok) {
                        throw new Error('API 请求失败，状态码: ' + res.status + ' (第 ' + (pageNum + 1) + ' 页)');
                    }
                    return res.json();
                });
            }

            // 递归拉取下一页
            function fetchNext() {
                return fetchPage(currentPage).then(function(data) {
                    if (currentPage === 0) {
                        totalCount = data.total;
                        totalPages = Math.ceil(totalCount / pageSize);
                        console.log('[item-exporter-bangumi] 总计 ' + totalCount + ' 条，共 ' + totalPages + ' 页');
                    }

                    var items = data.data;
                    if (items && items.length > 0) {
                        allItems = allItems.concat(items);
                    }

                    currentPage++;
                    var fetchedCount = allItems.length;
                    updateToast(currentPage, fetchedCount, totalCount);

                    // 还有下一页 → 延迟后继续
                    if (currentPage < totalPages) {
                        return new Promise(function(resolve) {
                            setTimeout(function() {
                                resolve(fetchNext());
                            }, fetchDelay);
                        });
                    }
                    // 全部完成
                    return Promise.resolve();
                });
            }

            fetchNext()
                .then(function() {
                    // ====== 全量数据已就绪，生成 MD ======
                    var subjectTypeMap = { 1: '书籍', 2: '动画', 3: '音乐', 4: '游戏', 6: '三次元' };
                    var collectionTypeMap = { 1: '想看', 2: '看过', 3: '在看', 4: '搁置', 5: '抛弃' };

                    var grouped = {};
                    allItems.forEach(function(item) {
                        var st = item.subject_type;
                        if (!grouped[st]) {
                            grouped[st] = [];
                        }
                        grouped[st].push(item);
                    });

                    var order = [1, 2, 3, 4, 6];
                    var lines = [];
                    lines.push('# ' + storedUsername + ' 的 Bangumi 收藏');
                    lines.push('');
                    lines.push('> 共 ' + totalCount + ' 条收藏');
                    lines.push('');

                    order.forEach(function(st) {
                        var list = grouped[st];
                        if (!list || list.length === 0) return;

                        lines.push('## ' + (subjectTypeMap[st] || ('类型 ' + st)));
                        lines.push('');

                        list.forEach(function(item) {
                            var name = item.subject.name;
                            var nameCn = item.subject.name_cn || '';
                            var title = nameCn ? nameCn + ' / ' + name : name;
                            var subjectTypeStr = subjectTypeMap[item.subject_type] || ('类型 ' + item.subject_type);
                            var status = collectionTypeMap[item.type] || ('未知(' + item.type + ')');
                            var rate = item.rate;
                            var comment = item.comment || '';
                            var updated = item.updated_at || '';

                            var obsidianTags = '';
                            var tagsArray = item.tags || [];
                            if (tagsArray.length > 0) {
                                obsidianTags = tagsArray.map(function(t) {
                                    return '#' + t;
                                }).join(' ');
                            }

                            lines.push('### ' + title);
                            lines.push('');
                            lines.push('- subject_type:: ' + subjectTypeStr);
                            lines.push('- status:: ' + status);
                            lines.push('- rate:: ' + rate);
                            lines.push('- updated_at:: ' + updated);
                            if (obsidianTags) {
                                lines.push('- tags:: ' + obsidianTags);
                            } else {
                                lines.push('- tags:: ');
                            }
                            lines.push('');
                            if (comment) {
                                lines.push('> ' + comment.replace(/\n/g, '\n> '));
                                lines.push('');
                            }
                        });
                    });

                    var mdContent = lines.join('\n');
                    var blob = new Blob([mdContent], { type: 'text/markdown' });
                    var downloadUrl = URL.createObjectURL(blob);
                    var a = document.createElement('a');
                    a.href = downloadUrl;
                    a.download = 'collections_' + storedUsername + '.md';
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(downloadUrl);
                    console.log('[item-exporter-bangumi] 下载完成，共 ' + allItems.length + ' 条记录');
                })
                .catch(function(err) {
                    console.error('[item-exporter-bangumi] 导出失败:', err);
                    toastText.textContent = '导出失败: ' + err.message;
                    toastBarInner.style.background = '#e74c3c';
                })
                .finally(function() {
                    link.textContent = '测试';
                    link.style.pointerEvents = '';
                    // 1.5 秒后隐藏 Toast
                    setTimeout(function() {
                        toast.classList.remove('bgm-toast--visible');
                        toastBarInner.style.background = '#ED6D8F';  // 恢复默认色
                    }, 2500);
                });
        });
        testLi.appendChild(link);
        dockUl.appendChild(testLi);
    }
})();
