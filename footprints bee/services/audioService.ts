const APPLAUSE_SOUND_URL = 'https://actions.google.com/sounds/v1/crowds/battle_crowd_celebrate_applaud.ogg';

let applauseAudio: HTMLAudioElement | null = null;

/**
 * Plays a pre-loaded applause sound effect.
 * Caches the Audio object for better performance on subsequent plays.
 */
export const playApplause = () => {
  try {
    if (!applauseAudio) {
      applauseAudio = new Audio(APPLAUSE_SOUND_URL);
      applauseAudio.preload = 'auto';
    }
    
    // Rewind to the start in case it's played again quickly
    applauseAudio.currentTime = 0;
    
    // The play() method returns a Promise which can be used to detect playback failure.
    const playPromise = applauseAudio.play();
    if (playPromise !== undefined) {
        playPromise.catch(error => {
            console.error("Failed to play applause sound:", error);
            // Audio playback can be blocked by browsers if there's no prior user interaction.
            // In this app, a user click triggers the game, so this should generally succeed.
        });
    }
  } catch (error) {
    console.error("Error initializing or playing audio:", error);
  }
};
