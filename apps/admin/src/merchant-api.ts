import axios from 'axios';
export const merchantApi=axios.create({baseURL:'/api/v1',withCredentials:true,withXSRFToken:true,xsrfCookieName:'csrf_token',xsrfHeaderName:'x-csrf-token',timeout:30000});
let refreshing:Promise<unknown>|null=null;
merchantApi.interceptors.response.use(r=>r,async error=>{
  const config=error.config;
  if(error.response?.status===401&&config&&!config.retried&&!/\/iam\/(otp|refresh|highstyle)/.test(config.url)){
    config.retried=true;
    try{refreshing ||= merchantApi.post('/iam/refresh').finally(()=>{refreshing=null;});await refreshing;return merchantApi(config);}catch{}
  }
  return Promise.reject(error);
});
export const apiError=(e:unknown)=>axios.isAxiosError(e)&&typeof e.response?.data?.message==='string'?e.response.data.message:'The operation failed. / تعذرت العملية.';
