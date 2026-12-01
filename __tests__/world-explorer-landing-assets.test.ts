import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {BufferGeometry, Group, Material, Mesh, Vector3} from 'three';
import {describe, expect, it} from 'vitest';
import {completeAvatars} from '../lib/avatar-collection';
import {continents} from '../lib/world-explorer/catalog';
import models from '../components/world-explorer/rigged-avatar-assets.json';
import facePositions from '../components/world-explorer/rider-faces.json';
import {addLandmarks} from '../components/world-explorer/globe-landmarks';

describe('World Explorer landing artwork',()=>{
  it('maps every current and legacy Game Room look to an individual seated illustration',()=>{
    expect(Object.keys(facePositions).sort()).toEqual(completeAvatars.map(look=>look.id).sort());
    for(const [id,face] of Object.entries(facePositions)){
      expect(existsSync(join('public',models.shared.heroDirectory,id+'.webp')),id).toBe(true);
      expect(face.every(value=>Number.isFinite(value)&&value>0&&value<1),id).toBe(true);
    }
    for(const region of continents)expect(existsSync('public/world-explorer/landing/card-'+region.id+'.webp'),region.id).toBe(true);
  });
  it('keeps all thirteen surface dioramas under 2,000 triangles and one draw call per site',()=>{
    const sites=new Group();
    addLandmarks(sites,(lng,lat,r)=>new Vector3(Math.cos(lat*Math.PI/180)*Math.cos(lng*Math.PI/180),Math.sin(lat*Math.PI/180),-Math.cos(lat*Math.PI/180)*Math.sin(lng*Math.PI/180)).multiplyScalar(r));
    expect(sites.children).toHaveLength(13);
    for(const site of sites.children){
      expect(site).toBeInstanceOf(Mesh);
      const mesh=site as Mesh;
      expect(mesh.geometry.attributes.position.count/3,site.name).toBeLessThan(2000);
      expect(mesh.position.length(),site.name).toBeCloseTo(2.012);
      mesh.geometry.dispose();
    }
    (sites.children[0] as Mesh<BufferGeometry,Material>).material.dispose();
  });
});
