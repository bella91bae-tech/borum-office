// 센터 공용 릴스 아이디어 허브 설정
window.REELS_HUB_CONFIG = {
  siteTitle: "헬스장 릴스 아이디어 보드",
  subtitle: "매주 금요일 업데이트 · 원본 영상 · 상세 적용 팁 · 썸네일 10선",
  // 실시간 센터 간 체크 공유용 Google Apps Script Web App URL (배포 후 붙여 넣기)
  // 비어 있으면 각 기기 브라우저(localStorage)에 임시 저장됩니다.
  syncEndpoint: "https://script.google.com/macros/s/AKfycby_U9-GdmIem2vYSxHOqjZQgKkPhmNJgAPOg_f0hmo22ZHqHy6T--3tIiVO3VXNpRKV/exec",
  centers: [
    { id: "jihaeng", name: "지행점", fullName: "운동가짐 지행점" },
    { id: "byeollae", name: "별내점", fullName: "운동가짐 별내점" },
    { id: "addgym", name: "애드짐", fullName: "애드짐" }
  ]
};
