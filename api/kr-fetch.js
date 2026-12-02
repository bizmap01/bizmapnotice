// api/kr-fetch.js
// 🇰🇷 한국 IP 중계기
// 전북테크노파크(jbtp.or.kr)·전남일자리경제진흥원(jepa.kr)은 해외 IP 접속을 끊어 버려서,
// 미국에 있는 GitHub Actions 크롤러로는 수집이 안 된다(2026-10월부터 매일 Timeout).
// 이 함수는 vercel.json의 "regions": ["icn1"] 설정으로 서울 리전에서 실행되므로,
// 크롤러가 이 함수에게 "이 페이지 대신 열어 줘"라고 부탁하면 한국 IP로 받아서 HTML을 돌려준다.
//
// 🔒 아무나 쓰는 프록시가 되지 않도록
//   1) KR_FETCH_SECRET 값을 헤더로 보낸 요청만 받고
//   2) 아래 허용 목록의 사이트만 열어 준다.

const ALLOWED_HOSTS = ['www.jbtp.or.kr', 'www.jepa.kr'];

export default async function handler(req, res) {
  const secret = process.env.KR_FETCH_SECRET;
  if (!secret) {
    return res.status(500).json({ ok: false, message: 'KR_FETCH_SECRET 환경 변수가 설정되지 않았습니다.' });
  }
  if (req.headers['x-kr-fetch-secret'] !== secret) {
    return res.status(401).json({ ok: false, message: '인증되지 않은 요청입니다.' });
  }

  let target;
  try {
    target = new URL(String(req.query.url || ''));
  } catch {
    return res.status(400).json({ ok: false, message: 'url 파라미터가 올바르지 않습니다.' });
  }
  if (target.protocol !== 'https:' || !ALLOWED_HOSTS.includes(target.hostname)) {
    return res.status(403).json({ ok: false, message: '허용되지 않은 주소입니다.' });
  }

  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'ko-KR,ko;q=0.9',
  };
  // https로 연결이 안 되면 같은 주소의 http로 한 번 더 시도한다(일부 기관 사이트는 http만 열려 있음).
  const attempts = [target.toString(), target.toString().replace(/^https:/, 'http:')];
  const errors = [];
  for (const url of attempts) {
    try {
      const upstream = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(20000) });
      const html = await upstream.text();
      return res.status(200).json({
        ok: true,
        status: upstream.status,
        region: process.env.VERCEL_REGION || '',
        via: url.startsWith('http:') ? 'http' : 'https',
        html,
      });
    } catch (err) {
      const cause = err && err.cause ? (err.cause.code || err.cause.name || err.cause.message || '') : '';
      errors.push(`${url.startsWith('http:') ? 'http' : 'https'}: ${err && err.message ? err.message : String(err)}${cause ? ' (' + cause + ')' : ''}`);
    }
  }
  return res.status(502).json({
    ok: false,
    region: process.env.VERCEL_REGION || '',
    message: '대상 사이트 요청 실패: ' + errors.join(' / '),
  });
}
