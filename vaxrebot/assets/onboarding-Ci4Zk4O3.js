const t=Object.freeze([{title:"Stop the spread",body:"Each face is a person and each line is a contact. Red faces are sick, and red lines are tonight's new cases unless you act."},{title:"Pick a tool, then tap",body:"Choose a tool from the tray, then tap a person or a line. Some tools open on a later day. When your actions run out, the next day starts on its own."},{title:"Win or lose",body:"You win when nobody is sick and lose at the case cap. Frail people (heart mark) die on their third night sick unless isolated. 3 stars: the best play."}]),i=(o,e)=>`
                <div class="onboarding-card">
                    <span class="onboarding-step">${e+1}</span>
                    <h3>${o.title}</h3>
                    <p>${o.body}</p>
                </div>`;function s(){if(document.querySelector(".onboarding-overlay"))return;const o=document.createElement("div");o.className="onboarding-overlay",o.innerHTML=`
        <div class="onboarding-dialog" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
            <h2 id="onboarding-title">How to play</h2>
            <p class="onboarding-intro">The short version.</p>
            <div class="onboarding-cards">${t.map(i).join("")}
            </div>
            <div class="onboarding-actions">
                <button class="btn btn--primary btn--lg" data-onboarding-dismiss>Got it</button>
            </div>
        </div>
    `;const e=()=>{document.removeEventListener("keydown",n),o.remove()},n=a=>{a.key==="Escape"&&e()};o.querySelector("[data-onboarding-dismiss]").addEventListener("click",e),document.addEventListener("keydown",n),document.body.appendChild(o)}export{t as HOW_TO_PLAY,s as showOnboarding};
