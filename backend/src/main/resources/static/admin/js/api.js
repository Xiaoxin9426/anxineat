/**
 * 后台请求层
 * ---------------------------------------------------------------------------
 * 只负责「发请求 / 注入 token / 统一错误码」，不依赖任何 UI 模块，
 * 方便被 views/* 与 core.js 复用，也避免循环依赖。
 *
 * 页面由 Spring Boot 以 /admin/index.html 提供，接口同源走相对路径；
 * 若把静态文件放到别的域名，请在同源 Nginx 上反代 /api 到后端。
 */

export const API_BASE = '';

let authToken = '';

/** 登录成功后由 core.saveSession 注入；退出登录时传空串清除 */
export function setAuthToken(token) {
  authToken = token || '';
}

export function getAuthToken() {
  return authToken;
}

/** 登录失效（1002）时由 app.js 注册的回调统一回登录页 */
let onUnauthorized = function () {};
export function setUnauthorizedHandler(fn) {
  if (typeof fn === 'function') onUnauthorized = fn;
}

/**
 * 统一请求入口：集中处理 token 注入、错误码、网络异常、加载态。
 * @param {string} method  GET / POST / PUT / DELETE
 * @param {string} path    以 /api 开头的接口路径
 * @param {object} [body]  请求体（GET 时为 query 参数对象）
 * @param {object} [opts]  { silent:true 静默（不显示遮罩、不提示业务错误）, loadingText }
 *
 * 注意：这里不直接操作 Loading / Toast，交给 core 里的包装层，
 * 因此本文件不 import 任何 UI 代码。
 */
export async function request(method, path, body, opts) {
  opts = opts || {};
  const isLogin = path === '/api/admin/login';
  const headers = { 'Content-Type': 'application/json' };
  if (authToken && !isLogin) headers['Authorization'] = 'Bearer ' + authToken;

  let url = API_BASE + path;
  let payload;
  if (body !== undefined && body !== null) {
    if (method === 'GET') {
      const qs = new URLSearchParams();
      Object.keys(body).forEach(k => {
        const v = body[k];
        if (v !== '' && v !== null && v !== undefined) qs.append(k, v);
      });
      const s = qs.toString();
      if (s) url += (url.includes('?') ? '&' : '?') + s;
    } else {
      payload = JSON.stringify(body);
    }
  }

  const res = await fetch(url, { method, headers, body: payload });
  let json;
  try {
    json = await res.json();
  } catch (e) {
    const err = new Error('BAD_RESPONSE');
    err.httpStatus = res.status;
    throw err;
  }

  // 登录失效：清 token 回到登录页（契约错误码 1002）
  if (json.code === 1002) {
    onUnauthorized(json.message);
    const err = new Error(json.message || '未登录');
    err.code = 1002;
    throw err;
  }
  if (json.code !== 0) {
    const err = new Error(json.message || ('操作失败（' + json.code + '）'));
    err.code = json.code;
    throw err;
  }
  return json.data;
}

/**
 * 上传图片到阿里云 OSS：选文件后由 core.uploadImage 调这里。
 * multipart 不能复用 request（它固定发 JSON），所以直接用 fetch。
 * @returns {Promise<{url:string,key?:string}>}
 */
export async function uploadFile(file, dir) {
  const fd = new FormData();
  fd.append('file', file);
  if (dir) fd.append('dir', dir);
  const headers = {};
  if (authToken) headers['Authorization'] = 'Bearer ' + authToken;
  const res = await fetch(API_BASE + '/api/admin/upload', { method: 'POST', headers, body: fd });
  let json;
  try {
    json = await res.json();
  } catch (e) {
    throw new Error('上传响应异常（HTTP ' + res.status + '）');
  }
  if (json.code === 1002) {
    onUnauthorized(json.message);
    const err = new Error(json.message || '未登录');
    err.code = 1002;
    throw err;
  }
  if (json.code !== 0) {
    const err = new Error(json.message || '上传失败');
    err.code = json.code;
    throw err;
  }
  return json.data || {};
}
