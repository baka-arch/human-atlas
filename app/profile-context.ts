import {createContext,useContext} from 'react';
import type {LocalProfile} from './profile-model';
export const ProfileContext=createContext<LocalProfile|null>(null);
export function useProfile(){
 const profile=useContext(ProfileContext);
 if(!profile)throw new Error('A local profile is required for this study session.');
 return profile;
}
