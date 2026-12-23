import {describe,expect,it} from 'vitest';
import {guestCopyId, migrateGuestDataToAccount} from '../features/synchronization/syncService';
import {buildBackupBundle,inspectBackupFileContent,applyBackupRestore} from '../storage/backup';
import {getSyncQueue,loadWorkspaceSnapshot,putAttachment,putCapsule,putCollection,putItem,putLink,resetDbConnectionForTest,setActiveAccountScope} from '../storage/db';
import type {KnowledgeItem} from '../types/quivra';

describe('Guest import and backup integrity',()=>{
  it('protects related records, remaps duplicated links and never imports consent or vault authority', async()=>{
    resetDbConnectionForTest();
    setActiveAccountScope('restore-policy');
    try {
      const item:KnowledgeItem={id:'a',type:'note',title:'A',content:'Original',tags:[],priority:'medium',status:'active',
        collectionId:'folder',attachmentIds:['file'],createdAt:1,updatedAt:1,accessedAt:1,pinned:false};
      await putCollection({id:'folder',name:'Folder',description:'',icon:'leaf',color:'#000000',createdAt:1,updatedAt:1});
      await putItem(item);
      await putItem({...item,id:'b',attachmentIds:[]});
      await putLink({id:'link',sourceId:'a',targetId:'b',relationType:'supports',createdAt:1});
      await putAttachment({id:'file',itemId:'a',name:'file.txt',mimeType:'text/plain',size:2,dataUrl:'data:text/plain;base64,SGk=',createdAt:1});
      const bundle=buildBackupBundle(await loadWorkspaceSnapshot());
      bundle.data.preferences.ai={...bundle.data.preferences.ai,consentGranted:true,enabled:true};
      bundle.data.attachments[0].storagePath='another-owner/workspace/file.txt';
      bundle.data.attachments[0].aiApproved=true;
      await putCollection({...bundle.data.collections[0],name:'New title'});
      await applyBackupRestore(bundle,'skip',[],true);
      const skipped=await loadWorkspaceSnapshot();
      expect(skipped.collections[0].name).toBe('New title');
      expect(skipped.preferences.ai.consentGranted).toBe(false);
      await applyBackupRestore(bundle,'keep-both',[],false);
      const restored=await loadWorkspaceSnapshot();
      expect(restored.items).toHaveLength(4);
      const duplicate=restored.links.find(link=>link.id!=='link')!;
      expect(duplicate.sourceId).not.toBe('a');
      expect(duplicate.targetId).not.toBe('b');
      const source=restored.items.find(note=>note.id===duplicate.sourceId)!;
      expect(source.collectionId).toBe(restored.collections.find(col=>col.name==='Folder')?.id);
      const file=restored.attachments.find(file=>file.itemId===source.id)!;
      expect(source.attachmentIds).toEqual([file.id]);
      expect(file.storagePath).toBeUndefined();
      expect(file.aiApproved).toBe(false);
      const queue=await getSyncQueue('restore-policy');
      bundle.data.items[0].content='Uncommitted text';
      bundle.data.links.push(bundle.data.links[0]);
      await expect(applyBackupRestore(bundle,'overwrite',[],false)).rejects.toThrow('repeated ID');
      expect(await loadWorkspaceSnapshot()).toEqual(restored);
      expect(await getSyncQueue('restore-policy')).toEqual(queue);
    } finally {resetDbConnectionForTest()}
  });
  it('remaps guest references, keeps edits, separates accounts and round-trips local attachments',async()=>{
    resetDbConnectionForTest();
    const item:KnowledgeItem={id:'note',type:'note',title:'Field note',content:'Guest text',tags:[],priority:'medium',status:'active',
      collectionId:'folder',attachmentIds:['local-file'],createdAt:1,updatedAt:1,accessedAt:1,pinned:false};
    await putCollection({id:'folder',name:'Field',description:'',color:'#102848',icon:'leaf',aiExcluded:true,createdAt:1,updatedAt:1});
    await putItem(item);
    await putItem({...item,id:'other',attachmentIds:[]});
    await putLink({id:'link',sourceId:'note',targetId:'other',relationType:'contradicts',createdAt:1});
    await putCapsule({id:'trail',icon:'route',name:'Walk',color:'#112233',description:'',createdAt:1,updatedAt:1,itemIds:['note','other']});
    const text='data:text/plain;base64,SGk=';
    await putAttachment({id:'local-file',itemId:'note',name:'field.txt',dataUrl:text,mimeType:'text/plain',size:2,createdAt:1});
    await putItem({...item,title:'Existing cloud copy',id:'other'},{scope:'first',skipQueue:true});
    expect(await migrateGuestDataToAccount('first')).toBe(1);
    const first=await loadWorkspaceSnapshot('first');
    const copy=guestCopyId('first','note');
    expect(first.items.find(i=>i.id==='other')?.title).toBe('Existing cloud copy');
    expect(first.items.find(i=>i.id===copy)?.collectionId).toBe(first.collections[0].id);
    expect(first.collections[0].aiExcluded).toBe(true);
    expect(first.links[0]).toMatchObject({sourceId:copy,targetId:'other',relationType:'contradicts'});
    expect(first.capsules[0].itemIds).toEqual([copy,'other']);
    expect(first.attachments[0]).toMatchObject({itemId:copy,dataUrl:text,aiApproved:false});
    expect(first.items.find(i=>i.id===copy)?.attachmentIds).toEqual([first.attachments[0].id]);
    await putItem({...first.items.find(i=>i.id===copy)!,content:'New account edit'},{scope:'first'});
    const before=await getSyncQueue('first');
    expect(before.some(row=>row.entityType==='attachment')).toBe(false);
    expect(await migrateGuestDataToAccount('first')).toBe(0);
    expect(await getSyncQueue('first')).toEqual(before);
    expect((await loadWorkspaceSnapshot('first')).items.find(i=>i.id===copy)?.content).toBe('New account edit');
    expect(await migrateGuestDataToAccount('second')).toBe(2);
    expect((await loadWorkspaceSnapshot('second')).items.some(i=>i.id===copy)).toBe(false);
    expect((await loadWorkspaceSnapshot('guest')).items.find(i=>i.id==='note')?.content).toBe('Guest text');
    const serialized=JSON.stringify(buildBackupBundle(first));
    const preview=inspectBackupFileContent(serialized,new TextEncoder().encode(serialized).length,[]);
    expect(preview.valid).toBe(true);
    setActiveAccountScope('backup-test');
    try {
      await applyBackupRestore(preview.bundle!,'skip',[],false);
      const restored=await loadWorkspaceSnapshot();
      expect(restored.attachments[0].dataUrl).toBe(text);
      expect(restored.items.find(i=>i.id===copy)?.attachmentIds).toEqual([restored.attachments[0].id]);
    } finally {resetDbConnectionForTest()}
  });
});
