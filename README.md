# 클릭스루 스킬 모음

Copilot 스킬 2개를 담은 저장소예요.
스킬은 `SKILL.md`(이름·설명·작업 순서)와 보조 파일이 들어 있는 폴더예요.

## 스킬 2개

### pitch-clickthrough-builder
- 입력: 화면 녹화 영상(mp4) 1개 + 강조할 포인트
- 산출물: 전체화면 클릭스루 `scene01.html` 1개
- 영상이 재생되다가 해설 박스에서 자동으로 멈추고, 클릭하면 이어서 재생돼요.
- 클릭스루는 보는 사람이 클릭하며 넘기는 데모 화면이에요.

### handson-html-builder
- 입력: UI 스크린샷 + 배우게 할 내용(학습 목표)
- 산출물: 단계형 핸즈온 HTML 1파일
- 핸즈온은 화면을 직접 눌러 보며 익히는 실습이에요.
- 스포트라이트(눌러야 할 곳만 밝게 보여 주는 강조), 설명 팝업, 클릭·입력 단계가 들어가요.

## 설치
1. 이 저장소를 받아요.
2. `skills/` 아래 폴더 2개를 사용자 스킬 폴더로 복사해요.
   - Windows 사용자 스킬 폴더: `%USERPROFILE%\.copilot\skills\`
3. 폴더 이름은 바꾸지 않아요. 각 `SKILL.md` 의 `name` 이 폴더 이름과 같아요.

```powershell
Copy-Item skills\* $env:USERPROFILE\.copilot\skills\ -Recurse
```

## 필요한 것
스킬 본문과 코드에서 실제로 쓰는 것만 적었어요.

### pitch-clickthrough-builder
- Python 3 와 `pip install imageio-ffmpeg numpy pillow playwright`
- ffmpeg 는 `imageio-ffmpeg` 가 주는 것을 써요.
- Microsoft Edge (Playwright 가 `msedge` 채널로 실행해요)
- Windows 글꼴 `C:\Windows\Fonts\malgunbd.ttf` (코드에 고정된 경로예요)

### handson-html-builder
- Node.js (`scripts/build.js`)
- 선택: `pip install fonttools brotli` (글꼴 일부만 담아 파일을 줄여요. 없으면 전체 글꼴을 넣어요)
- 확인용: `python -m http.server` 와 Playwright
- `retrofit/tools/` 도구: Python 3, Pillow, numpy, Playwright, Node.js
- `retrofit/tools/check.py` 는 Windows 글꼴 `malgun.ttf` 를 써요.

## 글꼴 라이선스
- 두 스킬 모두 Pretendard 글꼴(`PretendardVariable.woff2`)을 담고 있어요.
- 라이선스 전문은 `engine/fonts/LICENSE.txt` 예요(SIL Open Font License 1.1).
- 글꼴을 다시 배포할 때는 이 라이선스 파일을 함께 두세요.
- pitch-clickthrough-builder 는 `assets/` 에도 같은 글꼴 파일이 있어요.

---
라이선스는 아직 정하지 않았어요(폰트는 자체 라이선스를 따라요)
