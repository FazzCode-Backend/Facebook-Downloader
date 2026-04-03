const axios = require('axios');
const cheerio = require('cheerio');

const API_URL = 'https://v3.fdownloader.net/api/ajaxSearch';
const CONVERT_API = 'https://s2.vidcdn.app/api/json/convert';

// Helper untuk generate token (simulasi dari response)
function generateToken() {
  const timestamp = Math.floor(Date.now() / 1000);
  return {
    k_exp: timestamp + 3600,
    k_token: '923a872c05cfadbf9ab77ba03803d2682179c3304190b8147e859de5ec1c7d06'
  };
}

// Helper untuk ekstrak data dari HTML response
function parseHtmlResponse(html, url) {
  const $ = cheerio.load(html);
  const result = {
    title: '',
    thumbnail: '',
    duration: '',
    videos: [],
    audios: [],
    raw_data: {}
  };

  // Extract thumbnail
  const thumbnailImg = $('.image-fb img');
  if (thumbnailImg.length) {
    result.thumbnail = thumbnailImg.attr('src');
  }

  // Extract title/duration
  const contentDiv = $('.thumbnail .content');
  if (contentDiv.length) {
    result.title = contentDiv.find('h3').text().trim();
    const durationText = contentDiv.find('p').first().text().trim();
    result.duration = durationText;
  }

  // Extract video download links
  $('#fbdownloader .tab__content').each((idx, tab) => {
    const isMp4 = idx === 0;
    const rows = $(tab).find('tbody tr');
    
    rows.each((_, row) => {
      const quality = $(row).find('.video-quality').text().trim();
      const needsRender = $(row).find('td').eq(1).text().trim().toLowerCase() === 'ya';
      const downloadBtn = $(row).find('a.download-link-fb');
      const renderBtn = $(row).find('button');
      
      if (downloadBtn.length && downloadBtn.attr('href')) {
        const downloadUrl = downloadBtn.attr('href');
        if (isMp4) {
          result.videos.push({
            quality: quality,
            format: 'mp4',
            needs_render: false,
            download_url: downloadUrl
          });
        } else {
          result.audios.push({
            quality: quality,
            format: 'mp3',
            needs_render: false,
            download_url: downloadUrl
          });
        }
      } else if (renderBtn.length && renderBtn.data('videourl')) {
        const videoUrl = renderBtn.data('videourl');
        const videoType = renderBtn.data('videotype');
        const fquality = renderBtn.data('fquality');
        
        if (isMp4) {
          result.videos.push({
            quality: quality,
            format: 'mp4',
            needs_render: true,
            render_data: {
              url: videoUrl,
              type: videoType,
              quality: fquality,
              codec: renderBtn.data('videocodec')
            }
          });
        } else {
          const audioUrl = $('#audioUrl').val();
          const audioType = $('#audioType').val();
          if (audioUrl && quality) {
            result.audios.push({
              quality: quality,
              format: 'mp3',
              needs_render: true,
              render_data: {
                url: audioUrl,
                type: audioType,
                quality: quality.replace('kbps', '')
              }
            });
          }
        }
      }
    });
  });

  // Extract audio URL dari hidden input
  const audioUrlHidden = $('#audioUrl');
  if (audioUrlHidden.length && result.audios.length === 0) {
    const audioUrl = audioUrlHidden.val();
    const audioType = $('#audioType').val();
    if (audioUrl) {
      result.audios.push({
        quality: '128kbps',
        format: 'mp3',
        needs_render: true,
        render_data: {
          url: audioUrl,
          type: audioType,
          quality: '128'
        }
      });
    }
  }

  // Extract video ID
  const fbId = $('#FbId').val();
  if (fbId) {
    result.video_id = fbId;
  }

  // Extract token data dari script
  const scripts = $('script').filter((_, script) => {
    return $(script).html() && $(script).html().includes('c_token');
  });
  
  if (scripts.length) {
    const scriptContent = scripts.first().html();
    const cTokenMatch = scriptContent.match(/c_token\s*=\s*"([^"]+)"/);
    const kExpMatch = scriptContent.match(/k_exp\s*=\s*"([^"]+)"/);
    const kUrlConvertMatch = scriptContent.match(/k_url_convert\s*=\s*"([^"]+)"/);
    
    if (cTokenMatch) result.c_token = cTokenMatch[1];
    if (kExpMatch) result.k_exp = kExpMatch[1];
    if (kUrlConvertMatch) result.convert_api_url = kUrlConvertMatch[1];
  }

  return result;
}

// Fungsi untuk render video (convert)
async function renderVideo(renderData, cToken, kExp) {
  try {
    const requestData = new URLSearchParams();
    requestData.append('c_token', cToken);
    requestData.append('k_exp', kExp);
    requestData.append('videourl', renderData.url);
    requestData.append('videotype', renderData.type);
    requestData.append('fquality', renderData.quality);
    if (renderData.codec) {
      requestData.append('videocodec', renderData.codec);
    }

    const response = await axios.post(CONVERT_API, requestData, {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'Accept': '*/*',
        'User-Agent': 'Mozilla/5.0 (Android 15; Mobile; rv:149.0) Gecko/149.0 Firefox/149.0',
        'Referer': 'https://fdownloader.net/id'
      },
      timeout: 60000
    });

    if (response.data && response.data.status === 'ok' && response.data.url) {
      return {
        success: true,
        download_url: response.data.url,
        message: 'Render berhasil'
      };
    } else {
      return {
        success: false,
        message: response.data?.message || 'Render failed'
      };
    }
  } catch (error) {
    return {
      success: false,
      message: error.message
    };
  }
}

// Fungsi utama untuk download Facebook
async function downloadFacebook(url) {
  console.log(`[INFO] Memulai download untuk URL: ${url}\n`);

  // Validasi URL Facebook
  if (!url.includes('facebook.com') && !url.includes('fb.com')) {
    console.error('[ERROR] URL tidak valid. Harus berupa link Facebook (video/reel/post).');
    return;
  }

  try {
    const { k_exp, k_token } = generateToken();
    console.log('[INFO] Token berhasil digenerate');
    
    // Request ke API fdownloader
    const requestData = new URLSearchParams();
    requestData.append('k_exp', k_exp);
    requestData.append('k_token', k_token);
    requestData.append('q', url);
    requestData.append('lang', 'id');
    requestData.append('web', 'fdownloader.net');
    requestData.append('v', 'v2');
    requestData.append('w', '');
    requestData.append('cftoken', '0');

    console.log('[INFO] Mengirim request ke API fdownloader...');
    const response = await axios.post(API_URL, requestData, {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'Accept': '*/*',
        'User-Agent': 'Mozilla/5.0 (Android 15; Mobile; rv:149.0) Gecko/149.0 Firefox/149.0',
        'Referer': 'https://fdownloader.net/id'
      }
    });

    if (response.data.status !== 'ok') {
      console.error(`[ERROR] API Error: ${response.data.status || 'Unknown error'}`);
      return;
    }
    console.log('[INFO] Response API berhasil, mem-parsing HTML...');

    // Parse HTML response
    const parsedData = parseHtmlResponse(response.data.data, url);
    
    // Jika ada video yang perlu di-render, kita render satu per satu
    const videosToRender = parsedData.videos.filter(v => v.needs_render);
    const audiosToRender = parsedData.audios.filter(a => a.needs_render);
    
    console.log(`[INFO] Ditemukan ${videosToRender.length} video dan ${audiosToRender.length} audio yang perlu di-render.`);
    
    // Render videos yang perlu diproses
    for (let i = 0; i < videosToRender.length; i++) {
      const video = videosToRender[i];
      console.log(`[RENDER] Memproses video quality ${video.quality}...`);
      if (video.render_data && parsedData.c_token && parsedData.k_exp) {
        const renderResult = await renderVideo(
          video.render_data,
          parsedData.c_token,
          parsedData.k_exp
        );
        if (renderResult.success) {
          video.download_url = renderResult.download_url;
          video.needs_render = false;
          console.log(`[RENDER] ✓ Video ${video.quality} berhasil dirender`);
        } else {
          video.render_error = renderResult.message;
          console.log(`[RENDER] ✗ Video ${video.quality} gagal: ${renderResult.message}`);
        }
      } else {
        console.log(`[RENDER] ✗ Video ${video.quality} gagal: data render tidak lengkap`);
      }
    }
    
    // Render audios yang perlu diproses
    for (let i = 0; i < audiosToRender.length; i++) {
      const audio = audiosToRender[i];
      console.log(`[RENDER] Memproses audio quality ${audio.quality}...`);
      if (audio.render_data && parsedData.c_token && parsedData.k_exp) {
        const renderResult = await renderVideo(
          audio.render_data,
          parsedData.c_token,
          parsedData.k_exp
        );
        if (renderResult.success) {
          audio.download_url = renderResult.download_url;
          audio.needs_render = false;
          console.log(`[RENDER] ✓ Audio ${audio.quality} berhasil dirender`);
        } else {
          audio.render_error = renderResult.message;
          console.log(`[RENDER] ✗ Audio ${audio.quality} gagal: ${renderResult.message}`);
        }
      } else {
        console.log(`[RENDER] ✗ Audio ${audio.quality} gagal: data render tidak lengkap`);
      }
    }

    // Filter hanya yang memiliki download_url
    const availableVideos = parsedData.videos.filter(v => v.download_url);
    const availableAudios = parsedData.audios.filter(a => a.download_url);

    const result = {
      title: parsedData.title || 'Facebook Video',
      thumbnail: parsedData.thumbnail,
      duration: parsedData.duration,
      video_id: parsedData.video_id,
      videos: availableVideos.map(v => ({
        quality: v.quality,
        format: v.format,
        download_url: v.download_url
      })),
      audios: availableAudios.map(a => ({
        quality: a.quality,
        format: a.format,
        download_url: a.download_url
      }))
    };

    console.log(JSON.stringify({ status: true, author: 'FazzCode', result }, null, 2));

  } catch (err) {
    console.error('[ERROR]', err.message);
  }
}

// Ambil URL dari command line argument atau gunakan contoh
const url = process.argv[2] || 'https://www.facebook.com/reel/1388559639610098/';
downloadFacebook(url);
