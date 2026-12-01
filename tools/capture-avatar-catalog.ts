import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { avatarFrame, avatarGroups, completeAvatars } from '../lib/avatar-collection';
import { resolveDormAvatarStyle } from '../components/dormspace-3d/avatar-style';

async function capture() {
  const output = process.argv[2] ?? 'tmp/campus-character/catalog';
  await mkdir(output, { recursive: true });
  const rows = completeAvatars.map(avatar => ({
    id: avatar.id, name: avatar.name, group: avatar.group, description: avatar.description,
    reference: avatar.sheet, frame: avatarFrame(avatar),
    model: resolveDormAvatarStyle({ avatarId: avatar.id, outfitId: '', faceId: null }).style,
  }));
  await writeFile(join(output, 'avatar-catalog.json'), JSON.stringify(rows, null, 2));
  for (const group of avatarGroups) {
    const looks = rows.filter(row => row.group === group);
    const overlays = await Promise.all(looks.map(async (look, index) => {
      const left = (index % 6) * 205;
      const top = Math.floor(index / 6) * 260;
      const {x, y, width, height} = look.frame;
      const portrait = await sharp('public' + look.reference).extract({ left:x, top:y, width, height })
        .resize(200, 220, { fit:'contain', background:'#222734' }).flatten({ background:'#222734' }).png().toBuffer();
      const text = Buffer.from('<svg width="200" height="38" xmlns="http://www.w3.org/2000/svg"><text x="7" y="13" fill="white" font-size="13" font-family="Arial">'+look.name+'</text><text x="7" y="29" fill="#cfd8ee" font-size="10" font-family="Arial">'+look.id+'</text></svg>');
      return [{ input:portrait, left, top }, { input:text, left, top:top+222 }];
    }));
    await sharp({ create:{ width:1230, height:Math.ceil(looks.length / 6)*260, channels:3, background:'#191e2a' } })
      .composite(overlays.flat()).jpeg({ quality:89 }).toFile(join(output, group+'.jpg'));
  }
  console.log('Captured', rows.length, 'Game Room avatar references');
}

void capture().catch(error => { console.error(error); process.exitCode = 1; });
