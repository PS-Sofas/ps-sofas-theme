function handleize(str) {
  if (typeof str !== 'string') {
    return ''; // Or throw an error, depending on desired behavior for non-string input
  }
  return str
    .toLowerCase() // Convert to lowercase
    .replace(/\s+/g, '-') // Replace spaces with hyphens
    .replace(/[^a-z0-9-]/g, '') // Remove non-alphanumeric characters (except hyphens)
    .replace(/-+/g, '-') // Collapse multiple hyphens
    .replace(/^-+|-+$/g, ''); // Trim leading/trailing hyphens
}

let syncing = false; // guard flag

// resolves which drop item should be activated when the checkbox is checked,
// falling back to 1 if the configured index is missing or out of range.
// A configured index of 0 is valid and marks a dropdown WITHOUT an "off" value:
// its first real value sits at index 0 (see toggleInlineRadioButton).
const getToggleTargetIndex = (dropdown, dropItemsLength) => {
  const toggler = dropdown.querySelector('.radioButtonsOptionsToggler');
  const configuredIndex = parseInt(toggler?.dataset.toggleTargetIndex, 10);

  return (Number.isInteger(configuredIndex) && configuredIndex >= 0 && configuredIndex < dropItemsLength)
    ? configuredIndex
    : 1;
};

const toggleInlineRadioButton = (checkbox) => {
  // look for the nearest dropdown relative to the checkbox
  const dropdown = checkbox.closest('.pplr-dropdown');
  if (!dropdown) return;

  const dropItems = dropdown.querySelectorAll('.pplr-drop-item');
  if (dropItems.length < 1) return;

  const targetIndex = getToggleTargetIndex(dropdown, dropItems.length);
  // targetIndex >= 1 => dropItems[0] is the "off"/none value, so unchecking falls
  // back to it. targetIndex === 0 => the dropdown has NO off value (its first real
  // value is at index 0), so there is nothing to fall back to and unchecking must
  // clear the selection entirely.
  const hasOffValue = targetIndex >= 1;

  // Capture the currently-selected item BEFORE touching classes. For no-off
  // dropdowns we deselect it the Zepto-native way (by clicking it) rather than just
  // wiping the class/value, so Zepto updates its own selection state and any
  // conditional previews tied to that value re-evaluate and hide.
  const previouslyActive = [...dropItems].find(item => item.classList.contains('active'));

  if (checkbox.checked) {
    dropItems.forEach(item => item.classList.remove('active'));
    const target = dropItems[targetIndex];
    if (!target) return;
    if (hasOffValue) dropItems[0].classList.add('first-active');

    // Don't pre-add 'active' before clicking: some option types (e.g. a 2-value
    // "Seat Depth" dropdown) toggle on click via pplrselecteritemoption, so a target
    // that's already marked active gets deselected by its own click. Let the click
    // select it exactly like a real user click (which never has active pre-set).
    target.click();
    target.dispatchEvent(new Event('change', { bubbles: true }));
  } else if (hasOffValue) {
    // fall back to the "off" value at index 0
    dropItems.forEach(item => item.classList.remove('active'));
    dropItems[0].classList.remove('first-active');
    dropItems[0].click();
    dropItems[0].dispatchEvent(new Event('change', { bubbles: true }));
  } else {
    // no off value: deselect the active value the Zepto-native way by clicking it
    // (drop items toggle on click), so Zepto clears its own state and conditional
    // previews tied to the value re-hide. PPLR_CAlCULATE_PRICE runs right after this
    // via the checkbox's onchange.
    if (previouslyActive) {
      previouslyActive.click();
      previouslyActive.dispatchEvent(new Event('change', { bubbles: true }));
    }
    dropItems.forEach(item => item.classList.remove('active'));
    const valueInput = dropdown.querySelector('input.pplraddprice[type="hidden"]');
    if (valueInput) valueInput.value = '';
    // the drop-item click above runs syncCheckboxWithRadios, which re-checks the box
    // in no-off mode; we are unchecking, so restore the unchecked state (setting
    // .checked directly does not re-fire onchange, so there is no loop).
    checkbox.checked = false;
  }
};

const syncCheckboxWithRadios = (radio) => {
  const dropdown = radio.closest('.pplr-dropdown');
  const checkbox = dropdown.querySelector('.radioButtonsOptionsToggler .pplrcheckbox');
  const dropItems = dropdown.querySelectorAll('.pplr-drop-item');
  const targetIndex = getToggleTargetIndex(dropdown, dropItems.length);

  // The checkbox means "this option is active", so it stays checked for ANY of the
  // real values, not just the default target one.
  if (targetIndex >= 1) {
    // dropItems[0] is the "off"/none value: checked whenever a different value is picked
    checkbox.checked = (radio !== dropItems[0]);
  } else {
    // no off value: checked only while a value is actually selected. Drop items toggle
    // on click, so clicking the already-active box deselects it (nothing active) — in
    // that case the checkbox must uncheck too. (The active class is updated before this
    // runs, so reading it reflects the post-click state.)
    checkbox.checked = [...dropItems].some(item => item.classList.contains('active'));
  }
};

// A "show preview" swatch (pplr_show_preview) mirrors a driving option's selection —
// e.g. the Seat Depth preview image shown once Premium/Luxe is chosen. Clicking the
// preview image should toggle the WHOLE option off (image + driving box + checkbox),
// giving customers a second way to deselect (not just drop the preview's own swatch,
// which would leave the box/checkbox selected and desynced). The driving option is the
// nearest preceding .pplr-wrapper that has an activation checkbox and drop items (the
// preview is rendered right after it). We deselect it via the checkbox's uncheck flow,
// which clears the dropdown and lets Zepto's condition hide the preview.
document.addEventListener('click', (event) => {
  const swatch = event.target.closest('.pplr-wrapper.pplr_show_preview .pplr-swatch-element');
  if (!swatch) return;

  const previewWrap = swatch.closest('.pplr-wrapper.pplr_show_preview');

  // Reclining seat-placement previews (.pplr-reclining-seat-placements--N-seats) are a
  // selectable multi-swatch group — the customer picks WHICH seats recline — not a single
  // mirror image. A swatch click there must select that placement, so it must NOT run the
  // toggle-off flow below (which unchecked the whole reclining option and reverted the
  // seat count to 0). Native Zepto selection handles these swatches correctly on its own.
  if (previewWrap.matches('[class*="reclining-seat-placement"]')) return;

  let driver = previewWrap.previousElementSibling;
  while (driver && !(driver.matches('.pplr-wrapper')
    && driver.querySelector('.radioButtonsOptionsToggler .pplrcheckbox')
    && driver.querySelector('.pplr-drop-item'))) {
    driver = driver.previousElementSibling;
  }
  if (!driver) return;
  const driverCheckbox = driver.querySelector('.radioButtonsOptionsToggler .pplrcheckbox');

  // run after the native swatch toggle so the driver's state is settled; only act while
  // the option is still on (guards against the click firing twice)
  setTimeout(() => {
    if (driverCheckbox && driverCheckbox.checked) {
      driverCheckbox.checked = false;
      toggleInlineRadioButton(driverCheckbox);
      if (typeof window.PPLR_CAlCULATE_PRICE === 'function') window.PPLR_CAlCULATE_PRICE();
    }
  }, 0);
});

window.addEventListener("pplrAppInitiated", (event) => {
  
  const settings_icon = `<svg width="18" height="20" viewBox="0 0 18 20" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M7.89224 19.5C7.55124 19.5 7.25674 19.3868 7.00874 19.1605C6.76058 18.9343 6.60958 18.6558 6.55574 18.325L6.31149 16.4538C6.04366 16.3641 5.76899 16.2385 5.48749 16.077C5.20616 15.9153 4.95458 15.7423 4.73274 15.5577L2.99999 16.2943C2.68583 16.4328 2.37016 16.4462 2.05299 16.3345C1.73566 16.223 1.48916 16.0205 1.31349 15.727L0.186494 13.773C0.0108275 13.4795 -0.0397558 13.1689 0.0347442 12.8413C0.109077 12.5138 0.279578 12.2436 0.546244 12.0308L2.04424 10.9058C2.02124 10.7571 2.00491 10.6077 1.99524 10.4578C1.98558 10.3077 1.98074 10.1583 1.98074 10.0095C1.98074 9.86733 1.98558 9.72283 1.99524 9.576C2.00491 9.42917 2.02124 9.26858 2.04424 9.09425L0.546244 7.96925C0.279578 7.75642 0.110661 7.48458 0.0394942 7.15375C-0.0316724 6.82308 0.0205775 6.51092 0.196244 6.21725L1.31349 4.29225C1.48916 4.00508 1.73566 3.80417 2.05299 3.6895C2.37016 3.57467 2.68583 3.5865 2.99999 3.725L4.72299 4.452C4.96416 4.261 5.22158 4.08633 5.49524 3.928C5.76891 3.76967 6.03783 3.64242 6.30199 3.54625L6.55574 1.675C6.60958 1.34417 6.76058 1.06567 7.00874 0.8395C7.25674 0.613167 7.55124 0.5 7.89224 0.5H10.1077C10.4487 0.5 10.7432 0.613167 10.9912 0.8395C11.2394 1.06567 11.3904 1.34417 11.4442 1.675L11.6885 3.55575C11.9885 3.66475 12.2599 3.792 12.5027 3.9375C12.7457 4.083 12.991 4.2545 13.2385 4.452L15.0097 3.725C15.3237 3.5865 15.6394 3.57467 15.9567 3.6895C16.2741 3.80417 16.5205 4.00508 16.696 4.29225L17.8135 6.227C17.9892 6.5205 18.0397 6.83108 17.9652 7.15875C17.8909 7.48625 17.7204 7.75642 17.4537 7.96925L15.9172 9.123C15.9531 9.2845 15.9727 9.4355 15.976 9.576C15.9792 9.71633 15.9807 9.85767 15.9807 10C15.9807 10.1358 15.9775 10.274 15.971 10.4145C15.9647 10.5548 15.9417 10.7154 15.902 10.8963L17.4095 12.0308C17.6762 12.2436 17.8483 12.5138 17.926 12.8413C18.0035 13.1689 17.9544 13.4795 17.7787 13.773L16.646 15.7172C16.4705 16.0109 16.2225 16.2135 15.902 16.325C15.5815 16.4365 15.2642 16.423 14.95 16.2845L13.2385 15.548C12.991 15.7455 12.7384 15.9202 12.4807 16.072C12.2231 16.224 11.959 16.3481 11.6885 16.4443L11.4442 18.325C11.3904 18.6558 11.2394 18.9343 10.9912 19.1605C10.7432 19.3868 10.4487 19.5 10.1077 19.5H7.89224ZM9.01149 13C9.84349 13 10.5515 12.708 11.1355 12.124C11.7195 11.54 12.0115 10.832 12.0115 10C12.0115 9.168 11.7195 8.46 11.1355 7.876C10.5515 7.292 9.84349 7 9.01149 7C8.16916 7 7.45858 7.292 6.87974 7.876C6.30091 8.46 6.01149 9.168 6.01149 10C6.01149 10.832 6.30091 11.54 6.87974 12.124C7.45858 12.708 8.16916 13 9.01149 13Z" fill="#AC894C"/>
  </svg>`;

  const cross_icon = `<svg role="presentation" stroke-width="2" focusable="false" width="25px" height="25px" class="" viewBox="0 0 24 24">
        <path d="M17.658 6.343 6.344 17.657M17.658 17.657 6.344 6.343" stroke="currentColor"></path>
      </svg>`;

  let is_placeholder_placed = false;

  const placeholder = document.createElement("span");

  const zepto_block = document.querySelector(
    "div[id*='zepto_product_personalizer_product_personalizer_page']"
  );
  const zepto_drawer_container = document.querySelector(
    "[data-zepto-container]"
  );

  const visible_items = [
    ...zepto_block.querySelectorAll("div[data-main]" ?? []),
  ].filter((el) => el.style.display !== "none");


  let has_block_pop_type = false
  const block_pop_type = visible_items.filter( el => getComputedStyle(el).getPropertyValue('--position-type').includes("popup"));
  
  has_block_pop_type = block_pop_type.length > 1;
  
  let class_names_button
  if (visible_items > 2 || has_block_pop_type ) {
    class_names_button = ["show_zepto_drawer_button"]
  } else {
    class_names_button = ["show_zepto_drawer_button", "hidden"]
  }
  

  let intervalId = null;

  const show_drawer_button = document.createElement("button");
  show_drawer_button.classList.add(...class_names_button);
  show_drawer_button.innerHTML = `
        <div class="show_zepto_drawer_button__text-block">
            <div>
              <span>Customize</span>
              <p>${customizeButtonText}</p>
            </div>
            <div class="zepto_drawer_button__badge">
                ${customizeButtonBadge}
            </div>
        </div>
        <span>${settings_icon}</span>
        `;

  const close_cross_btn = document.createElement("button");
  close_cross_btn.classList.add("zepto-drawer-close-button");
  close_cross_btn.innerHTML = cross_icon;
  close_cross_btn.addEventListener("click", () => {
    onClose();
    hideAfterFirstThree();
  });

  const aprrove_btn = document.createElement("button");
  aprrove_btn.classList.add("zepto-drawer-approve-button");
  aprrove_btn.innerHTML = `<span>APPLY CUSTOMIZATIONS</span>`;
  aprrove_btn.addEventListener("click", () => {
    onClose();
    hideAfterFirstThree();
  });

  zepto_drawer_container.addEventListener("click", (e) => {
    if (e.target === zepto_drawer_container) {
      onClose();
      hideAfterFirstThree();
    }
  });

  function open() {
    document.body.style.overflow = "hidden";
    if (!is_placeholder_placed) {
      zepto_block.parentElement.insertBefore(placeholder, zepto_block);
      is_placeholder_placed = true;
    }
    zepto_block.append(close_cross_btn);
    zepto_drawer_container.append(zepto_block);
    zepto_block.setAttribute("custom-zepto-drawer", "open");
    displayAfterFirstThree();

    saveScrollPosition()
  }

  show_drawer_button.addEventListener("click", () => {
    hideAfterFirstThree()
    open();
  });

  zepto_block.appendChild(show_drawer_button);
  zepto_block.appendChild(aprrove_btn);
  hideAfterFirstThree();

  function saveScrollPosition() {
    window.savedScrollY = window.scrollY;
  };

  function restoreScrollPosition() {
    if (typeof window.savedScrollY === 'number') {
      window.scrollTo({ top: window.savedScrollY, behavior: 'instant' });
      window.savedScrollY = null
    }
  };

  function onClose() {
    clearInterval(intervalId);
    placeholder.parentElement.insertBefore(zepto_block, placeholder);
    zepto_block.removeAttribute("custom-zepto-drawer");
    document.body.style.overflow = "auto";
    const errors = document.querySelectorAll(".pplr_red_wrapper");
    errors.forEach((el) => el.classList.remove("pplr_red_wrapper"));


    intervalId = setInterval(() => {
      const errors = [...document.querySelectorAll(".pplr_red_wrapper")].filter( nodeElement => {
        return getComputedStyle(nodeElement).display === "none"
      });      
      if (
        errors.length &&
        zepto_block.getAttribute("custom-zepto-drawer") !== "open"
      ) {
        open();
      }
    }, 500);
    
    restoreScrollPosition();
  }

  function hideAfterFirstThree() {
    const visible_items = [
      ...zepto_block.querySelectorAll("div[data-main]" ?? []),
    ].filter((el) => el.style.display !== "none" && !getComputedStyle(el).getPropertyValue('--position-type'))
    visible_items.forEach((item, index) => {
      if (index > 2) {
        item.classList.add("show-only-drawer");
        item.setAttribute("after-first-three-hidden", "true");
      } else {
        item.classList.add("show-only-not-drawer");
      }
    });
  }

  function displayAfterFirstThree() {
    visible_items.forEach((item, index) => {
      if (item.getAttribute("after-first-three-hidden")) {
        // item.removeAttribute('after-first-three-hidden')
      }
    });
  }

  intervalId = setInterval(() => {
    const errors = document.querySelectorAll(".pplr_red_wrapper");
    if (
      errors.length &&
      zepto_block.getAttribute("custom-zepto-drawer") !== "open"
    ) {
      // open();
      console.log('Found errors while adding to the cart: ', errors);
    }
  }, 500);

  const labels = document.querySelectorAll("label.oindexlabel");
  if (labels.length) {
    labels.forEach((label) => {
      if (!label.getAttribute("data-btn-added")) {
        const option = label.textContent;
        if (window.shopProductOptionsDetails[option]) {
          const html = `
          <button type="button" class="product-option__info-btn" aria-controls="product-option-details-${option.toLowerCase()}" aria-expanded="false">
            <svg class="icon icon-info-solid-accent" width="20" height="20" viewBox="0 0 20 20" role="presentation">
              <circle cx="10" cy="10" r="10" fill="#F1E4AF"></circle>
              <path d="M9.41896 7.6H11.019V14H9.41896V7.6ZM9.19229 5.42667C9.19229 5.16889 9.28563 4.94667 9.47229 4.76C9.66785 4.56444 9.91229 4.46667 10.2056 4.46667C10.499 4.46667 10.7434 4.56 10.939 4.74667C11.1434 4.92444 11.2456 5.15111 11.2456 5.42667C11.2456 5.70222 11.1434 5.93333 10.939 6.12C10.7434 6.29778 10.499 6.38667 10.2056 6.38667C9.91229 6.38667 9.66785 6.29333 9.47229 6.10667C9.28563 5.91111 9.19229 5.68444 9.19229 5.42667Z" fill="#272727"></path><path d="M0 256C0 114.6 114.6 0 256 0C397.4 0 512 114.6 512 256C512 397.4 397.4 512 256 512C114.6 512 0 397.4 0 256zM371.8 211.8C382.7 200.9 382.7 183.1 371.8 172.2C360.9 161.3 343.1 161.3 332.2 172.2L224 280.4L179.8 236.2C168.9 225.3 151.1 225.3 140.2 236.2C129.3 247.1 129.3 264.9 140.2 275.8L204.2 339.8C215.1 350.7 232.9 350.7 243.8 339.8L371.8 211.8z" fill="currentColor"></path>
            </svg>
          </button>
          <div class="prose" hidden>
            ${window.shopProductOptionsDetails[option]}
          </div>
          `;
          label.insertAdjacentHTML("beforeend", html);

          const btn = label.querySelector("button");
          if (btn) {
            btn.addEventListener("click", () => {
              const zeptoModal = document.getElementById("zepto-custom-modal");
              zeptoModal.querySelector("[zepto-custom-modal-body]").innerHTML =
                "";
              const modalContent = label
                .querySelector(".prose[hidden]")
                ?.cloneNode(true);
              modalContent.hidden = false;
              zeptoModal
                .querySelector("[zepto-custom-modal-body]")
                .appendChild(modalContent);
              zeptoModal && (zeptoModal.style.display = "flex");
            });
          }
          label.setAttribute("data-btn-added", true);
        }
      }
    });
  }

  const imagesWithoutBgBlocks = document.querySelectorAll(
    "span.pplrimage[data-image]"
  );

  imagesWithoutBgBlocks.forEach((block) => {
    const imageSrc = block.getAttribute("data-image");
    block.style.backgroundImage = `url('${imageSrc}')`;
  });


  /* vDEV */
  (() => {
    const form = document.querySelector(".product-personalizer");

    if (form) {
      const popupButton = document.querySelector(".show_zepto_drawer_button");

      if (popupButton) {
        popupButton.addEventListener("click", () => {
          if (!form.classList.contains("product-personalizer--is-rendered")) {
            form.classList.add("product-personalizer--is-rendered");

            const icon = document.createElement("div");
            icon.classList.add("product-personalizer__icon");
            icon.innerHTML = settings_icon;
            form.prepend(icon);
          }
        });
      }

      const applyButton = form.querySelector(
        ".pplr-wrapper.pplr-apply-customizations"
      );

      if (applyButton) {
        applyButton.addEventListener("click", () => {
          close_cross_btn.click();
        });
      }

      const formOptions = form.querySelectorAll(
        ".pplr-wrapper:not(.pplr-wrapper--is-rendered)"
      );

      formOptions.forEach((formOption) => {
        const formOption__label = formOption.querySelector(".pplrlabel");

        const formOption__clonedLabel = formOption__label.cloneNode(true);
        const formOption__clonedLabel__tooltip =
          formOption__clonedLabel.querySelector(".ptooltip");

        if (formOption__clonedLabel__tooltip) {
          formOption__clonedLabel__tooltip.remove();
        }

        const formOption__labelText =
          formOption__clonedLabel.textContent.trim();
        formOption.setAttribute("data-option-name", formOption__labelText);
        formOption.setAttribute("data-option-name-slug", handleize(formOption__labelText));

        if (
          formOption__label &&
          formOption.classList.contains("pplr-dropdown")
        ) {
          formOption__label.childNodes.forEach((node) => {
            if (
              node.nodeType === Node.TEXT_NODE &&
              node.textContent.includes(" I ")
            ) {
              const [title, desc] = node.textContent.split(" I ");
              const newNode = document.createElement("span");
              newNode.innerHTML = `${title} I <span class="text-subdued">${desc.trim()}</span>`;
              formOption__label.replaceChild(newNode, node);
            }
          });

          formOption.classList.add("pplr-wrapper--is-rendered");
        } else if (formOption.classList.contains("pplr-checkbox")) {
          const formOption__label2 = formOption.querySelector(".oindexlabel");

          if (formOption__label2.textContent.includes(" I ")) {
            const [title, desc] = formOption__label2.textContent.split(" I ");
            // Two sibling spans (not nested) so the title and the "| <subtitle>"
            // prompt are separate flex items of the oindexlabel, giving the same
            // 8px flex-gap before the pipe as swatch sections like Dimensions
            // (whose "| Select" comes from a ::before flex item).
            formOption__label2.innerHTML = `<span>${title.trim()}</span><span class="text-subdued">| ${desc.trim()}</span>`;
          }

          const formOption__tooltip = formOption.querySelector(".ptooltip");

          // Optional title line between the section header and the checkbox, from
          // the matching theme block's "Checkbox title line" setting (carried on
          // the buybox shell as data-checkbox-title). Match the shell by handleize
          // on both sides so the slug convention is consistent.
          const optionSlug = handleize(formOption__labelText);
          const shell = [...document.querySelectorAll(".variant-picker__option--zepto")]
            .find((el) => handleize(el.getAttribute("data-option-name") || "") === optionSlug);
          const checkboxTitle = shell && shell.getAttribute("data-checkbox-title");

          if (checkboxTitle && !formOption.querySelector(".pplr-injected-title")) {
            // Render as a real .pplrlabel so it inherits the swatch-title styling
            // (20px, tooltip placement, spacing) for a 1:1 match with swatch
            // sections like Dimensions. The tooltip lives in the title line.
            const titleEl = document.createElement("label");
            titleEl.className = "pplrlabel pplr-injected-title";
            titleEl.textContent = checkboxTitle + " ";
            if (formOption__tooltip) titleEl.appendChild(formOption__tooltip);
            formOption__label2.insertAdjacentElement("afterend", titleEl);
          } else if (formOption__tooltip && formOption__label) {
            // No title line: keep the tooltip on the checkbox row itself.
            formOption__label.appendChild(formOption__tooltip);
          }
        }

        let formOption__labels = formOption.querySelectorAll(
          ".img_dropdown .ppdata"
        );

        formOption__labels.forEach((formOption__label) => {
          const text = formOption__label.textContent.trim();

          const match = text.match(/^(.*?)(\(\+[\s]*\$?[0-9,.]+\$?\))/);

          if (!match) {
            return;
          }

          const textPart = match[1].trim();
          const pricePart = match[2].trim();

          formOption__label.textContent = "";

          const textSpan = document.createElement("span");
          textSpan.innerHTML = textPart.replace(/ \((.+)\)$/, "<br>($1)");

          const priceSmall = document.createElement("small");
          priceSmall.textContent = pricePart;

          formOption__label.appendChild(textSpan);
          formOption__label.appendChild(priceSmall);
        });

        formOption__labels = formOption.querySelectorAll(
          ".pplr-wrapper .pplr_checkbox_l"
        );

        formOption__labels.forEach((formOption__label) => {
          const input = formOption__label.querySelector("input");
          const labelText =
            formOption__label.childNodes[
              formOption__label.childNodes.length - 1
            ].nodeValue?.trim();

          if (!labelText) return;

          const match = labelText.match(/^(.*?)(\(\+[\s]*\$?[0-9,.]+\$?\))/);
          if (!match) return;

          const textPart = match[1].trim();
          const pricePart = match[2].trim();

          formOption__label.childNodes[
            formOption__label.childNodes.length - 1
          ].nodeValue = "";

          const spanWrapper = document.createElement("span");
          spanWrapper.className = "pplr_checkbox_l-text";

          const textSpan = document.createElement("span");
          textSpan.textContent = textPart;

          const priceSmall = document.createElement("small");
          priceSmall.textContent = pricePart;

          spanWrapper.appendChild(textSpan);
          spanWrapper.appendChild(priceSmall);
          formOption__label.appendChild(spanWrapper);
        });

        const formOption__tooltip = formOption.querySelector(".ptooltip");

        if (formOption__tooltip) {
          const originalTooltip = document.querySelector(
            `.variant-picker__option--zepto[data-option-name="${formOption__labelText}"] [aria-controls]`
          );

          if (!originalTooltip) {
            return;
          }

          formOption__tooltip.classList.add("has--custom-drawer");

          formOption__tooltip.addEventListener("click", () => {
            if (originalTooltip) {
              originalTooltip.click();
            }
          });
        }

        const formOptionRadioButtonsOptionsToggler = document.querySelector(`.variant-picker__option--zepto[data-option-name-slug="${handleize(formOption__labelText)}"] .radioButtonsOptionsToggler`);

        if (formOptionRadioButtonsOptionsToggler) {
          const formOption__radiobuttons = formOption.querySelectorAll(".pplr-drop-item");
          formOption__label.parentNode.insertBefore(formOptionRadioButtonsOptionsToggler, formOption__label.nextSibling);
          if (formOption__radiobuttons) {
            formOption__radiobuttons.forEach(radio => {
              radio.setAttribute('onclick', radio.getAttribute('onclick') + `;syncCheckboxWithRadios(this);`);
            });

            // No-off dropdowns (target index 0) have no "off" value at index 0, so
            // Zepto's default of auto-selecting the first drop item wrongly pre-selects
            // a real value (e.g. "Premium") — and any conditional preview tied to it —
            // while the activation checkbox is still unchecked. Clear that initial
            // selection the Zepto-native way (click the active item to toggle it off) so
            // "checkbox off" truly means "nothing selected" on load and the preview stays
            // hidden. Guarded on the checkbox still being unchecked (never clobber a fast
            // user click); repeated deferred in case Zepto applies its default late.
            const initCheckbox = formOptionRadioButtonsOptionsToggler.querySelector('.pplrcheckbox');
            const initTargetIndex = getToggleTargetIndex(formOption, formOption__radiobuttons.length);
            if (initTargetIndex === 0 && initCheckbox && !initCheckbox.checked) {
              const clearInitialSelection = () => {
                if (initCheckbox.checked) return; // user activated the option — keep it
                const active = [...formOption__radiobuttons].find(item => item.classList.contains('active'));
                if (!active) return; // nothing auto-selected — already clean
                active.click(); // Zepto-native toggle-off: updates state + re-evaluates conditions
                active.dispatchEvent(new Event('change', { bubbles: true }));
                formOption__radiobuttons.forEach(item => item.classList.remove('active'));
                const valueInput = formOption.querySelector('input.pplraddprice[type="hidden"]');
                if (valueInput) valueInput.value = '';
                initCheckbox.checked = false; // the click re-checks via syncCheckboxWithRadios; undo it
                if (typeof window.PPLR_CAlCULATE_PRICE === 'function') window.PPLR_CAlCULATE_PRICE();
              };
              clearInitialSelection();
              setTimeout(clearInitialSelection, 0);
              setTimeout(clearInitialSelection, 500);
            }
          }
        }
      });

      reorderOptions()
      addShowMore()
    }

    function reorderOptions(){

      const visibleItems = [
        ...zepto_block.querySelectorAll("div[data-main]" ?? []),
      ];

      const popupButton = document.querySelector(".show_zepto_drawer_button");
      const bottomOptionsNames = JSON.parse(document.querySelector('[data-bottom-options]')?.dataset.bottomOptions || '[]')

      if(bottomOptionsNames.length && popupButton){
        const bottomOptions = bottomOptionsNames.map(optionName => {
          return visibleItems.find((el) => el.dataset.optionName === optionName);
        })

        if(bottomOptions.length){
          const topOptions = visibleItems.filter((el) => !bottomOptions.includes(el));

          topOptions.forEach((element, index) => element.style.order = index + 1);
          popupButton.style.order = topOptions.length + 1;
          bottomOptions.forEach((element, index) => element && (element.style.order = index + topOptions.length + 2));

          popupButton.classList.add('custom-order');
        }
      }
    }

    function addShowMore(){
      const wrapper = document.querySelector('.pplr-wrapper[data-option-name="Add-ons"]');

      if (wrapper) {
        const addons = wrapper.querySelectorAll('.pplr-swatch-element[data-variant]');

        if (addons.length > 3) {
          addons.forEach((addon, index) => {
            if (index >= 3) {
              addon.style.setProperty('display', 'none', 'important');
            }
          });

          const toggleBtn = document.querySelector('[data-addon-button]')?.content?.querySelector('.addon__show-button')?.cloneNode(true);
          const toggleBtnText = toggleBtn?.querySelector('[data-text]');
          if(!toggleBtn) return;

          let isExpanded = false;

          toggleBtn.addEventListener('click', () => {
            isExpanded = !isExpanded;

            addons.forEach((addon, index) => {
              if (index >= 3) {
                isExpanded ?
                addon.style.setProperty('display', 'block', 'important') :
                addon.style.setProperty('display', 'none', 'important')
              }
            });

            toggleBtnText.textContent = isExpanded ? toggleBtn.dataset.showLess : toggleBtn.dataset.showMore;
            toggleBtn.classList.toggle("addon__show-button--expended",isExpanded)
          });

          const swatchContainer = wrapper.querySelector('.pplrgcolor');
          if (swatchContainer) {
            swatchContainer.appendChild(toggleBtn);
          }
        }
      }
    }
  })();

  /* /vDEV */

  // Use Nice Select 2 UI library for Samsung browsers exclusively
  // Target your select(s)
  const problematicSamsungSelect = document.querySelectorAll('select[name="properties[Leather Type]"]');
  const isSamsung = /SamsungBrowser/i.test(navigator.userAgent)
  // const isSamsung = true; // set to UA detect later

  if (isSamsung) {
    document.documentElement.classList.add('is-samsung-browser');
    // Load CSS
    const nsCss = document.createElement('link');
    nsCss.rel = 'stylesheet';
    nsCss.href = 'https://cdn.jsdelivr.net/npm/nice-select2/dist/css/nice-select2.css';
    document.head.appendChild(nsCss);

    // Load JS then init
    const nsJs = document.createElement('script');
    nsJs.src = 'https://cdn.jsdelivr.net/npm/nice-select2/dist/js/nice-select2.js';
    nsJs.onload = () => {
      problematicSamsungSelect && problematicSamsungSelect.forEach(sel => {
        // Basic placeholder as before
        const placeholder =
          sel.getAttribute('placeholder') ||
          sel.querySelector('option[disabled][selected]')?.textContent?.trim() ||
          sel.querySelector('option')?.textContent?.trim() ||
          '';

        // Bind Nice Select 2
        NiceSelect.bind(sel, {
          searchable: false,
          placeholder
        });

        // Wrapper right after the original select
        const wrapper = sel.nextElementSibling;
        if (!wrapper || !wrapper.classList.contains('nice-select')) return;

        // Helper to strip unwanted classes
        const stripUnwanted = () => {
          wrapper.classList.remove('pplr_select', 'pplraddprice', 'cstmfy_c_required');
        };

        // Initial cleanup in case classes were copied on bind
        setTimeout(stripUnwanted, 100);

        // After each change, clean again after 100ms
        sel.addEventListener('change', () => {
          setTimeout(stripUnwanted, 100);
        });
      });
    };

    document.head.appendChild(nsJs);
  }
});

let pplrAddInFlight = false;
window.addEventListener('pplrAddToCartCompleted' , function(e) {
  e.preventDefault();
  console.log('PPLR Add to cart completed event fired', e);
  if (pplrAddInFlight) {
    return;
  }

  const productForm = document.querySelector('form[is="product-form"]');
  if (!productForm) {
    return;
  }

  const variantIdInput = productForm.querySelector('input[name="id"]');
  if (!variantIdInput?.value) {
    return;
  }

  console.log(variantIdInput.value);

  const submitButtons = Array.from(productForm.elements).filter(
    (button) => button.type === 'submit'
  );
  submitButtons.forEach((submitButton) => {
    submitButton.setAttribute('aria-busy', 'true');
  });

  const sectionsToBundle = ['variant-added', 'variant-added-accesories-info'];
  document.documentElement.dispatchEvent(
    new CustomEvent('cart:prepare-bundled-sections', {
      bubbles: true,
      detail: { sections: sectionsToBundle },
    })
  );

  pplrAddInFlight = true;
  (async () => {
    // Fetch section HTML for the current variant without adding it again.
    const productHandle =
      productForm.dataset.productHandle ||
      window.ShopifyAnalytics?.meta?.product?.handle ||
      (location.pathname.includes('/products/')
        ? location.pathname.split('/products/')[1]?.split('/')[0]
        : null);
    const sectionsUrl = `${Shopify.routes.root}variants/${variantIdInput.value}`;
    const sectionsResponse = await fetch(
      `${Shopify.routes.root}products/${productHandle}?sections=${sectionsToBundle.join(',')}&sections_url=${encodeURIComponent(sectionsUrl)}`,
      { headers: { 'X-Requested-With': 'XMLHttpRequest' } },
    );
    const bundledSections = sectionsResponse.ok ? await sectionsResponse.json() : {};

    const accessoriesMarkup = bundledSections?.['variant-added-accesories-info'] || '';
    const hasAccessoriesDrawer = (() => {
      if (typeof accessoriesMarkup !== 'string') return false;
      const temp = document.createElement('div');
      temp.innerHTML = accessoriesMarkup;
      return Boolean(temp.querySelector('.accessories-drawer-info'));
    })();
    if (!hasAccessoriesDrawer) {
      window.location.href = `${Shopify.routes.root}cart`;
      return;
    }

    const cartContent = await (await fetch(`${Shopify.routes.root}cart.js`)).json();
    cartContent['sections'] = bundledSections;

    const matchedItem = cartContent.items?.find(
      (item) => `${item.id}` === `${variantIdInput.value}`,
    );

    productForm.dispatchEvent(
      new CustomEvent('variant:add:accessories', {
        bubbles: true,
        detail: {
          items: matchedItem ? [matchedItem] : [],
          cart: cartContent,
        },
      }),
    );

    document.documentElement.dispatchEvent(
      new CustomEvent('cart:change', {
        bubbles: true,
        detail: {
          baseEvent: 'variant:add',
          cart: cartContent,
        },
      }),
    );
  })().finally(() => {
    submitButtons.forEach((submitButton) => {
      submitButton.removeAttribute('aria-busy');
    });
    pplrAddInFlight = false;
  });
});