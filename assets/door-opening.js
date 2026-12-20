(() => {
  const panel = document.getElementById('opening-check');
  if (!panel) return;
  const fields = [...panel.querySelectorAll('input')];
  const result = panel.querySelector('output');
  const millimetres = value => new Intl.NumberFormat('en-US', {maximumFractionDigits: 2}).format(value);
  function calculate() {
    if (fields.some(field => !field.value || !field.validity.valid)) {
      result.textContent = 'Enter both frame dimensions and all four allowances in mm. Use 0 for a side with no allowance.';
      return;
    }
    const [width, height, left, right, top, bottom] = fields.map(field => field.valueAsNumber);
    result.textContent = 'Calculated opening (W × H)   ' + millimetres(width + left + right) + ' × ' + millimetres(height + top + bottom) + ' mm';
  }
  panel.addEventListener('input', calculate);
  calculate();
})();
