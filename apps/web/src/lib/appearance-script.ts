export const APPEARANCE_KEY = 'jotion:appearance';

/** Läuft im <head> vor dem ersten Zeichnen, sonst blitzte kurz die Standardfarbe auf */
export const APPEARANCE_SCRIPT = `try{var a=JSON.parse(localStorage.getItem('${APPEARANCE_KEY}')||'{}'),d=document.documentElement.dataset;if(a.accent)d.accent=a.accent;if(a.look)d.look=a.look}catch(e){}`;
