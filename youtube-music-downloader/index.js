const express = require('express');
const path = require('path');
const bodyParser = require('body-parser');
const playlist = require('yt-playlist');
const ytdl = require('ytdl-core');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('@ffmpeg-installer/ffmpeg').path;
const fs = require('fs');
const archiver = require('archiver');

ffmpeg.setFfmpegPath(ffmpegPath);

const app = express();
const port = 3000;

const tempDir = path.join(__dirname, 'temp_audio');
if (!fs.existsSync(tempDir)) {
  fs.mkdirSync(tempDir);
}

app.use(express.static(path.join(__dirname, 'public')));
app.use(bodyParser.urlencoded({ extended: true }));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.post('/download', async (req, res) => {
  const { playlistUrl } = req.body;

  if (!playlistUrl) {
    return res.status(400).send('Playlist URL is required');
  }

  try {
    const data = await playlist(playlistUrl);
    const playlistName = data.data.name.replace(/[^\w\s]/gi, '') || 'playlist';
    const videos = data.data.videos;

    const downloadPromises = videos.map(video => {
        const videoUrl = `https://www.youtube.com/watch?v=${video.id}`;
        const videoTitle = video.title.replace(/[^\w\s]/gi, ''); // Sanitize title
        const outputFilePath = path.join(tempDir, `${videoTitle}.mp3`);

        const audioStream = ytdl(videoUrl, { filter: 'audioonly' });

        return new Promise((resolve, reject) => {
            ffmpeg(audioStream)
            .audioBitrate(128)
            .save(outputFilePath)
            .on('end', () => {
                console.log(`Finished converting: ${videoTitle}`);
                resolve(outputFilePath);
            })
            .on('error', (err) => {
                console.error(`Error converting ${videoTitle}:`, err);
                reject(err);
            });
        });
    });

    await Promise.all(downloadPromises);

    const zipPath = path.join(__dirname, `${playlistName}.zip`);
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', {
      zlib: { level: 9 }
    });

    output.on('close', () => {
      res.download(zipPath, `${playlistName}.zip`, (err) => {
        if (err) {
          console.error(err);
        }
        // Clean up
        fs.unlinkSync(zipPath);
        fs.readdirSync(tempDir).forEach(file => {
          fs.unlinkSync(path.join(tempDir, file));
        });
      });
    });

    archive.on('error', (err) => {
      throw err;
    });

    archive.pipe(output);
    archive.directory(tempDir, false);
    archive.finalize();

  } catch (err) {
    console.error(err);
    res.status(500).send('Error processing playlist.');
  }
});

app.listen(port, () => {
  console.log(`Server listening at http://localhost:${port}`);
});
