import {Choice} from '../ui/Select';
import {createItem,saveAccount} from '../../lib/accounts';
import {useToastStore} from '../../store/useToastStore';
import {DirectMessages,Library,type AccountProps} from '../AccountSpace';
import {useWorkspace} from '../../lib/workspace';
import ProjectSpace from '../ProjectSpace';
import PersonalNotes from '../PersonalNotes';

interface Props extends Omit<AccountProps,"user"> {
  loading?:boolean;
  page:'chat'|'files'|'notes';
  project:string;
  memo:string;
  choose:(id:string)=>void;
  onOpenCard:(id:string,board:string)=>void;

}
export default function TeamPage({page,project,memo,choose,onOpenCard,loading,...account}:Props){
  const {boards,user}=useWorkspace();
  const notes=page==='notes';
  const board=boards.find(b=>b.id===project);
  return <div className="wp-page"><div className="wp-page-inner team-page">
    <header className="wp-hero compact">
      <h1 className="wp-display md">{{chat:'Messages',files:'Drive',notes:'Notes'}[page]}</h1>
      <div className="space-tools">
        {(boards.length>0 || notes) && <Choice aria-label="Workspace location" value={board?.id||(project==='account'?'account':'')} onChange={choice=>choose(choice)}>
          <option value="">{notes?'Personal notes':page==='chat'?'Direct & group messages':'My files'}</option>
          {notes && <option value="account">Shared notes</option>}
          {boards.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
        </Choice>}
      </div>
    </header>
    {board ? <ProjectSpace key={board.id} board={board} kind={notes?'note':page==='files'?'file':'chat'} onOpenCard={id=>onOpenCard(id,board.id)}/>
      : user && <>
        {account.error && <p role="alert">{account.error} <button className="wp-text-link" onClick={account.refresh}>Retry</button></p>}
        {notes && project!=='account' ? <PersonalNotes key={user.id+memo} account={user.id} start={memo} copy={async note=>{
              const toast=useToastStore.getState().showToast;
              try{
                await saveAccount(user,{...createItem(user,'note'),title:note.title,body:note.text},'add');
                await account.refresh();
                choose('account');
                toast('Private copy saved. Select Share to invite people.','success');
              }catch(e){toast((e as Error).message,'error');}
            }}/>
          :loading?<div className="wp-skeleton-stack" role="status" aria-label={'Loading '+(page==='chat'?'messages':notes?'shared notes':'files')}>
            <span/><span/><span/>
          </div>
          :page==='chat'?<DirectMessages key={account.focus || user.id} user={user} {...account}/>
          :<Library key={account.focus || user.id} notes={notes} user={user} {...account}/>}
      </>}
  </div></div>;
}
