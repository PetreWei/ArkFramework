#pragma once
#include <windows.h>
#include <ark/runtime_paths.h>

namespace ark::ui {
// Native windows use the same saved setting as the web client.
inline thread_local unsigned language = 2;
inline void load_language(const std::filesystem::path& ini) {
    wchar_t code[16]{};
    GetPrivateProfileStringW(L"ui", L"locale", L"", code, 16, ini.c_str());
    language = !wcscmp(code,L"zh-CN") ? 0 : !wcscmp(code,L"zh-TW") ? 1 :
               !wcscmp(code,L"ja") ? 3 : !wcscmp(code,L"ko") ? 4 :
               !wcscmp(code,L"en") || GetPrivateProfileIntW(L"ui",L"english",0,ini.c_str()) ? 2 : 0;
}

struct Label {
    const wchar_t* text[5];
    const wchar_t* operator()() const { return text[language]; }
};

inline constexpr Label open{{
    L"打开工作台",
    L"開啟工作臺",
    L"Open workbench",
    L"ワークベンチを開く",
    L"작업대 열기"
}};
inline constexpr Label connected{{
    L"游戏已连接",
    L"遊戲已連線",
    L"Game connected",
    L"ゲーム接続済み",
    L"게임 연결됨"
}};
inline constexpr Label running{{
    L"正在连接游戏",
    L"正在連線遊戲",
    L"Connecting to game",
    L"ゲームに接続中",
    L"게임 연결 중"
}};
inline constexpr Label missing{{
    L"原生运行文件不完整",
    L"原生執行檔案不完整",
    L"Native runtime incomplete",
    L"実行ファイルが不足しています",
    L"런타임 파일 누락"
}};
inline constexpr Label launch{{
    L"启用游戏连接…",
    L"啟用遊戲連線…",
    L"Enable game connection…",
    L"ゲーム接続を有効にする…",
    L"게임 연결 활성화…"
}};
inline constexpr Label gameOpen{{
    L"游戏运行中，未连接",
    L"遊戲執行中，未連線",
    L"Game running · Offline",
    L"ゲーム起動中・未接続",
    L"게임 실행 중 · 미연결"
}};
inline constexpr Label gameClosed{{
    L"游戏未启动",
    L"遊戲未啟動",
    L"Game closed",
    L"ゲーム未起動",
    L"게임 미실행"
}};
inline constexpr Label stopWaiting{{
    L"停止等待游戏",
    L"停止等待遊戲",
    L"Stop waiting for game",
    L"ゲームの起動待ちを停止",
    L"게임 시작 대기 중지"
}};
inline constexpr Label waitGame{{
    L"等待游戏启动",
    L"等待遊戲啟動",
    L"Waiting for game",
    L"ゲーム起動待ち",
    L"게임 시작 대기 중"
}};
inline constexpr Label nextGame{{
    L"等待游戏重新启动",
    L"等待遊戲重新啟動",
    L"Waiting for next launch",
    L"ゲーム再起動待ち",
    L"게임 재시작 대기 중"
}};
inline constexpr Label loadingGame{{
    L"正在加载",
    L"正在載入",
    L"Loading",
    L"読み込み中",
    L"불러오는 중"
}};
inline constexpr Label failedConnection{{
    L"游戏连接失败",
    L"遊戲連線失敗",
    L"Connection failed",
    L"接続失敗",
    L"연결 실패"
}};
inline constexpr Label restart{{
    L"重启 Web 服务",
    L"重啟 Web 服務",
    L"Restart web service",
    L"Web サービスを再起動",
    L"웹 서비스 재시작"
}};
inline constexpr Label exitManaged{{
    L"退出工作台并停止监视",
    L"退出工作臺並停止監看",
    L"Quit workbench and stop monitoring",
    L"ワークベンチを終了して監視を停止",
    L"작업대 종료 및 모니터링 중지"
}};
inline constexpr Label exitService{{
    L"退出 ArkFramework",
    L"退出 ArkFramework",
    L"Quit ArkFramework",
    L"ArkFramework を終了",
    L"ArkFramework 종료"
}};
inline constexpr Label alreadyLoaded{{
    L"当前游戏已加载框架，请在 Web 工作台的系统页查看连接状态。",
    L"當前遊戲已載入框架，請在 Web 工作臺的系統頁檢視連線狀態。",
    L"Framework loaded. Check System in the workbench.",
    L"読み込み済みです。システムで接続を確認してください。",
    L"로드되었습니다. 시스템에서 연결을 확인하세요."
}};
inline constexpr Label missingFiles{{
    L"缺少原生运行文件：",
    L"缺少原生執行檔案：",
    L"Missing runtime files",
    L"不足しているファイル",
    L"누락된 파일"
}};
inline constexpr Label coreRunning{{
    L"框架已运行。请在 Web 工作台的「系统」页查看连接状态。",
    L"框架已執行。請在 Web 工作臺的「系統」頁檢視連線狀態。",
    L"Framework running. Check System in the workbench.",
    L"実行中です。システムで接続を確認してください。",
    L"실행 중입니다. 시스템에서 연결을 확인하세요."
}};
inline constexpr Label loaderRunning{{
    L"加载器已运行。请在 Web 工作台的「系统」页查看连接状态。",
    L"載入器已執行。請在 Web 工作臺的「系統」頁檢視連線狀態。",
    L"Launcher running. Check System in the workbench.",
    L"ランチャーは実行中です。システムで接続を確認してください。",
    L"런처가 실행 중입니다. 시스템에서 연결을 확인하세요."
}};
inline constexpr Label checkTray{{
    L"ArkFramework 已在运行，请查看任务栏或从鹰角启动器开始游戏。",
    L"ArkFramework 已在執行，請檢視工作列或從鷹角啟動器開始遊戲。",
    L"ArkFramework is running. Check the tray or start the game from Hypergryph Launcher.",
    L"実行中です。トレイを確認するか公式ランチャーからゲームを起動してください。",
    L"실행 중입니다. 트레이를 확인하거나 공식 런처에서 게임을 시작하세요."
}};
inline constexpr Label launchError{{
    L"未启动加载器。Windows 错误 ",
    L"未啟動載入器。Windows 錯誤 ",
    L"Launcher failed. Windows error ",
    L"起動失敗。Windows エラー ",
    L"런처 시작 실패. Windows 오류 "
}};
inline constexpr Label unknown{{
    L"无法确认当前运行状态。",
    L"無法確認當前執行狀態。",
    L"Could not confirm the current status.",
    L"状態を確認できません。",
    L"상태를 확인할 수 없습니다."
}};
inline constexpr Label alreadyRunning{{
    L"ArkFramework 已在运行。",
    L"ArkFramework 已在執行。",
    L"ArkFramework is already running.",
    L"ArkFramework は実行中です。",
    L"ArkFramework가 이미 실행 중입니다."
}};
inline constexpr Label windowError{{
    L"无法创建启动状态窗口。Windows 错误 ",
    L"無法建立啟動狀態視窗。Windows 錯誤 ",
    L"Could not open the status window. Windows error ",
    L"状態ウィンドウを開けません。Windows エラー ",
    L"상태 창을 열 수 없습니다. Windows 오류 "
}};
inline constexpr Label migrationError{{
    L"运行目录迁移未完成。原文件已保留，请检查目录冲突。",
    L"執行目錄遷移未完成。原檔案已保留，請檢查目錄衝突。",
    L"Migration incomplete. Original files preserved. Check for directory conflicts.",
    L"移行が完了しませんでした。元のファイルは保持されています。競合を確認してください。",
    L"이전 실패. 원본 파일은 보존되었습니다. 폴더 충돌을 확인하세요."
}};
inline constexpr Label switchPrompt{{
    L"工作台程序已更换。切换到本次启动的版本？\n\n切换会断开旧页面，游戏不会重启。已写入磁盘的草稿可恢复，请先备份重要编队。",
    L"工作臺程式已更換。切換到本次啟動的版本？\n\n切換會斷開舊頁面，遊戲不會重啟。已寫入磁碟的草稿可恢復，請先備份重要編隊。",
    L"Switch to the newly launched workbench?\n\nOld tabs will disconnect. The game will stay open. Saved drafts can be restored. Back up important squads first.",
    L"新しいバージョンに切り替えますか？\n\n古いタブは切断されます。ゲームは継続します。保存済みの下書きは復元できます。先に編成をバックアップしてください。",
    L"새 버전으로 전환할까요?\n\n이전 탭의 연결이 끊깁니다. 게임은 유지됩니다. 저장된 초안은 복구할 수 있습니다. 먼저 편성을 백업하세요."
}};
inline constexpr Label switchTitle{{
    L"ArkFramework · 切换版本",
    L"ArkFramework · 切換版本",
    L"ArkFramework · Switch version",
    L"ArkFramework · バージョン切替",
    L"ArkFramework · 버전 전환"
}};
inline constexpr Label exiting{{
    L"旧工作台仍在退出。请稍后重新打开。",
    L"舊工作臺仍在退出。請稍後重新開啟。",
    L"The previous workbench is still closing. Try again shortly.",
    L"終了処理中です。しばらくしてから再試行してください。",
    L"이전 작업대가 종료 중입니다. 잠시 후 다시 시도하세요."
}};
inline constexpr Label openFailed{{
    L"无法启动本地服务或默认浏览器。",
    L"無法啟動本地服務或預設瀏覽器。",
    L"Could not start the local service or default browser.",
    L"サービスまたはブラウザーを起動できません。",
    L"서비스 또는 브라우저를 시작할 수 없습니다."
}};
inline constexpr Label directoryError{{
    L"无法读取运行目录或桌面会话。请检查文件和访问权限。",
    L"無法讀取執行目錄或桌面會話。請檢查檔案和訪問許可權。",
    L"Could not read the runtime directory or desktop session. Check files and permissions.",
    L"実行フォルダーまたはセッションを読み取れません。ファイルと権限を確認してください。",
    L"실행 폴더 또는 세션을 읽을 수 없습니다. 파일과 권한을 확인하세요."
}};
inline constexpr Label attached{{
    L"已连接运行中的框架（PID %lu）。",
    L"已連線執行中的框架（PID %lu）。",
    L"Connected to running framework (PID %lu).",
    L"実行中のフレームワークに接続しました (PID %lu)。",
    L"프레임워크에 연결되었습니다 (PID %lu)."
}};
inline constexpr Label newLogs{{
    L"仅跟随本目录下的新日志：%ls。若从其他目录启动，请使用原目录的加载器。",
    L"僅跟隨本目錄下的新日誌：%ls。若從其他目錄啟動，請使用原目錄的載入器。",
    L"Watching new logs at %ls. Use the launcher from the original directory.",
    L"新しいログを監視中 %ls。元のフォルダーのランチャーを使用してください。",
    L"새 로그 감시 중 %ls. 원래 폴더의 런처를 사용하세요."
}};
inline constexpr Label sessionEnded{{
    L"会话结束。如需监听下次启动，请重新打开加载器。",
    L"會話結束。如需監聽下次啟動，請重新開啟載入器。",
    L"Session ended. Reopen the launcher for the next session.",
    L"セッション終了。次回はランチャーを再起動してください。",
    L"세션 종료. 다음 세션에서 런처를 다시 여세요."
}};
inline constexpr Label missingFile{{
    L"缺少 %ls：请保持加载器所在文件夹完整。",
    L"缺少 %ls：請保持載入器所在資料夾完整。",
    L"Missing %ls. Keep the launcher directory intact.",
    L"%ls がありません。フォルダー構成を確認してください。",
    L"%ls 누락. 런처 폴더를 확인하세요."
}};
inline constexpr Label notReady{{
    L"当前游戏未检测到就绪的框架。首次载入请保持此窗口打开，再重启游戏。",
    L"當前遊戲未檢測到就緒的框架。首次載入請保持此視窗開啟，再重啟遊戲。",
    L"Framework unavailable. Leave this window open and restart the game for initial setup.",
    L"未接続です。初回はこの画面を開いたままゲームを再起動してください。",
    L"연결되지 않았습니다. 처음에는 이 창을 열어 둔 채 게임을 다시 시작하세요."
}};
inline constexpr Label waitError{{
    L"等待游戏时出错：%ls（Windows 错误 %lu）。",
    L"等待遊戲時出錯：%ls（Windows 錯誤 %lu）。",
    L"Could not wait for game. %ls (Windows error %lu).",
    L"ゲーム待機失敗 %ls (Windows エラー %lu)。",
    L"게임 대기 실패 %ls (Windows 오류 %lu)."
}};
inline constexpr Label found{{
    L"检测到游戏启动（PID %lu），正在加载……",
    L"檢測到遊戲啟動（PID %lu），正在載入……",
    L"Game detected (PID %lu). Loading…",
    L"ゲームを検出 (PID %lu)。読み込み中…",
    L"게임 감지 (PID %lu). 로드 중…"
}};
inline constexpr Label loadFailed{{
    L"加载失败：%ls（Windows 错误 %lu）。不会对同一个游戏进程重试。",
    L"載入失敗：%ls（Windows 錯誤 %lu）。不會對同一個遊戲程序重試。",
    L"Load failed. %ls (Windows error %lu). No retry for this process.",
    L"読み込み失敗 %ls (Windows エラー %lu)。同じプロセスでは再試行しません。",
    L"로드 실패 %ls (Windows 오류 %lu). 같은 프로세스에서 재시도하지 않습니다."
}};
inline constexpr Label loaded{{
    L"加载完成。请在 Web 工作台的「系统」页查看状态。",
    L"載入完成。請在 Web 工作臺的「系統」頁檢視狀態。",
    L"Loaded. Check System in the workbench.",
    L"読み込み完了。システムで確認してください。",
    L"로드 완료. 시스템에서 확인하세요."
}};
inline constexpr Label gameExit{{
    L"游戏已退出。",
    L"遊戲已退出。",
    L"Game closed.",
    L"ゲーム終了。",
    L"게임 종료."
}};
inline constexpr Label title{{
    L"ArkFramework 加载器",
    L"ArkFramework 載入器",
    L"ArkFramework Launcher",
    L"ArkFramework ランチャー",
    L"ArkFramework 런처"
}};
inline constexpr Label elevating{{
    L"游戏以管理员权限运行，加载器需要同样的权限，正在请求……",
    L"遊戲以管理員許可權執行，載入器需要同樣的許可權，正在請求……",
    L"The game runs as administrator. Requesting matching permissions…",
    L"ゲームと同じ管理者権限を要求中…",
    L"게임과 동일한 관리자 권한 요청 중…"
}};
inline constexpr Label denied{{
    L"未获得管理员权限（Windows 错误 %lu），无法加载。",
    L"未獲得管理員許可權（Windows 錯誤 %lu），無法載入。",
    L"Administrator access unavailable (Windows error %lu).",
    L"管理者権限を取得できません (Windows エラー %lu)。",
    L"관리자 권한 없음 (Windows 오류 %lu)."
}};
inline constexpr Label directory{{
    L"ArkFramework 目录：%ls",
    L"ArkFramework 目錄：%ls",
    L"ArkFramework directory · %ls",
    L"ArkFramework フォルダー · %ls",
    L"ArkFramework 폴더 · %ls"
}};
inline constexpr Label storage{{
    L"插件、日志、缓存和导出都保存在这个目录，不会写入游戏目录。",
    L"外掛、日誌、快取和匯出都儲存在這個目錄，不會寫入遊戲目錄。",
    L"Plugins, logs, caches and exports stay here, outside the game directory.",
    L"プラグイン、ログ、キャッシュ、出力先はゲーム外のこのフォルダーです。",
    L"플러그인, 로그, 캐시, 내보내기 파일은 게임 폴더 외부의 이곳에 저장됩니다."
}};
inline constexpr Label close{{
    L"按任意键关闭窗口。",
    L"按任意鍵關閉視窗。",
    L"Press any key to close.",
    L"何かキーを押して閉じます。",
    L"아무 키나 눌러 닫으세요."
}};
inline constexpr Label waiting{{
    L"正在等待明日方舟启动（不限时）。请正常启动游戏；关闭本窗口即可退出。",
    L"正在等待明日方舟啟動（不限時）。請正常啟動遊戲；關閉本視窗即可退出。",
    L"Waiting for Arknights. Start the game normally or close this window to exit.",
    L"ゲームの起動を待っています。通常通り起動するか、この画面を閉じて終了してください。",
    L"게임 시작 대기 중. 평소처럼 시작하거나 이 창을 닫아 종료하세요."
}};
} // namespace ark::ui
