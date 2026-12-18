import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import { recipesApi } from '../services/recipesApi';
import '../styles/recipes-safety.css';

const blankSafety = { title: '', area: '', instructions: '', intervalHours: '24' };
const when = (value) => new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const dishImages = [[/butter chicken/i, 'butter-chicken.jpg'], [/chicken tikka/i, 'chicken-tikka.jpg'], [/chickpea|chana/i, 'chickpea-bowl-photo.jpg'], [/brownie/i, 'chocolate-brownie.jpg'], [/chole bhature/i, 'chole-bhature.jpg'], [/filter coffee/i, 'filter-coffee.jpg'], [/garden salad|salad/i, 'garden-salad.jpg'], [/gulab jamun/i, 'gulab-jamun.jpg'], [/biryani/i, 'hyderabadi-biryani.jpg'], [/mango lassi/i, 'mango-lassi.jpg'], [/masala dosa/i, 'masala-dosa.jpg'], [/mushroom/i, 'mushroom-pepper-fry-photo.jpg'], [/palak paneer/i, 'palak-paneer.jpg'], [/tomato soup/i, 'tomato-soup-photo.jpg'], [/hakka noodles/i, 'hakka-noodles.jpg'], [/roti|naan/i, 'tandoori-roti-photo.jpg']];
const recipeImage = (product) => product.imageUrl || `/menu/${dishImages.find(([pattern]) => pattern.test(product.name))?.[1] || 'chickpea-bowl-photo.jpg'}`;

export default function RecipesSafety() {
  const { user } = useAuth();
  const permissions = user?.permissions || [];
  const canReadRecipes = permissions.includes('recipes:read');
  const canEditRecipes = permissions.includes('recipes:manage');
  const canReadSafety = permissions.includes('food-safety:read');
  const canManageSafety = permissions.includes('food-safety:manage');
  const canCompleteSafety = permissions.includes('food-safety:complete');
  const [tab, setTab] = useState(canReadRecipes ? 'recipes' : 'safety');
  const [products, setProducts] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [recipe, setRecipe] = useState({ ingredients: [], allergens: '', instructions: '' });
  const [tasks, setTasks] = useState([]);
  const [taskForm, setTaskForm] = useState(blankSafety);
  const [editingSafetyId, setEditingSafetyId] = useState(null);
  const [pdfDialog, setPdfDialog] = useState(false);
  const [pdfPassword, setPdfPassword] = useState('');
  const [pdfPasswordConfirm, setPdfPasswordConfirm] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [recipeSearch, setRecipeSearch] = useState('');

  const selectedProduct = useMemo(() => products.find((item) => String(item.id) === String(selectedId)), [products, selectedId]);
  const recipeReadyCount = products.filter((product) => product.recipeIngredients?.length || product.recipeInstructions?.trim()).length;
  const recipeIngredientCount = products.reduce((count, product) => count + (product.recipeIngredients?.length || 0), 0);
  const averagePrep = products.length ? Math.round(products.reduce((total, product) => total + (Number(product.prepTimeMinutes) || 0), 0) / products.length) : 0;
  const filteredProducts = products.filter((product) => product.name.toLowerCase().includes(recipeSearch.trim().toLowerCase()));
  const loadRecipes = async () => {
    if (!canReadRecipes) return;
    const [productResponse, inventoryResponse] = await Promise.all([
      recipesApi.getProducts(),
      canEditRecipes ? recipesApi.getInventoryOptions() : Promise.resolve({ data: { items: [] } }),
    ]);
    const rows = productResponse.data.products || [];
    setProducts(rows);
    setInventory(inventoryResponse.data.items || []);
    if (!selectedId && rows.length) selectProduct(rows[0], rows);
    else if (selectedId) {
      const current = rows.find((item) => String(item.id) === String(selectedId));
      if (current) selectProduct(current, rows);
    }
  };
  const loadSafety = async () => {
    if (!canReadSafety) return;
    const response = await recipesApi.getSafetyTasks();
    setTasks(response.data.tasks || []);
  };
  const load = async () => {
    setLoading(true);
    setError('');
    try { await Promise.all([loadRecipes(), loadSafety()]); }
    catch (requestError) { setError(requestError.message || 'Recipe and food safety records could not be loaded.'); }
    finally { setLoading(false); }
  };
  const selectProduct = (product, rows = products) => {
    if (!product) return;
    setSelectedId(String(product.id));
    setRecipe({
      ingredients: (product.recipeIngredients || []).map((line) => ({ inventoryItemId: String(line.inventoryItemId), quantity: String(line.quantity) })),
      allergens: (product.allergens || []).join(', '),
      instructions: product.recipeInstructions || '',
    });
    if (rows !== products) setProducts(rows);
  };

  useEffect(() => { load(); }, [canReadRecipes, canEditRecipes, canReadSafety]);

  const saveRecipe = async (event) => {
    event.preventDefault();
    if (!selectedProduct) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const response = await recipesApi.saveRecipe(selectedProduct.id, {
        ingredients: recipe.ingredients.filter((line) => line.inventoryItemId && line.quantity).map((line) => ({ inventoryItemId: Number(line.inventoryItemId), quantity: Number(line.quantity) })),
        allergens: recipe.allergens.split(',').map((value) => value.trim()).filter(Boolean),
        instructions: recipe.instructions,
      });
      const updated = response.data.product;
      setProducts((current) => current.map((item) => item.id === updated.id ? updated : item));
      selectProduct(updated);
      setNotice('Recipe saved. New orders will use these ingredient quantities.');
    } catch (requestError) { setError(requestError.message || 'Recipe could not be saved.'); }
    finally { setSaving(false); }
  };
  const downloadRecipePdf = async () => {
    if (pdfPassword.length < 8 || new TextEncoder().encode(pdfPassword).length > 127) { setError('Use a PDF password between 8 and 127 UTF-8 bytes.'); return; }
    if (pdfPassword !== pdfPasswordConfirm) { setError('The PDF passwords do not match.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      const blob = await recipesApi.downloadPdf(selectedProduct.id, pdfPassword);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${selectedProduct.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'recipe'}-recipe.pdf`;
      document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
      setPdfPassword(''); setPdfPasswordConfirm(''); setPdfDialog(false);
      setNotice('Password-protected recipe PDF downloaded. Share its password separately with authorized kitchen staff.');
    } catch (requestError) { setError(requestError.message || 'Recipe PDF could not be generated.'); }
    finally { setSaving(false); }
  };
  const closePdfDialog = () => { setPdfDialog(false); setPdfPassword(''); setPdfPasswordConfirm(''); };

  const addIngredient = () => setRecipe((current) => ({ ...current, ingredients: [...current.ingredients, { inventoryItemId: '', quantity: '1' }] }));
  const changeIngredient = (index, key, value) => setRecipe((current) => ({ ...current, ingredients: current.ingredients.map((line, i) => i === index ? { ...line, [key]: value } : line) }));
  const removeIngredient = (index) => setRecipe((current) => ({ ...current, ingredients: current.ingredients.filter((_, i) => i !== index) }));

  const saveSafetyTask = async (event) => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const data = { ...taskForm, intervalHours: Number(taskForm.intervalHours) };
      if (editingSafetyId) await recipesApi.updateSafetyTask(editingSafetyId, data);
      else await recipesApi.createSafetyTask(data);
      setTaskForm(blankSafety); setEditingSafetyId(null); setNotice(editingSafetyId ? 'Cleaning reminder updated.' : 'Cleaning reminder added.'); await loadSafety();
    } catch (requestError) { setError(requestError.message || 'Cleaning reminder could not be saved.'); }
    finally { setSaving(false); }
  };
  const completeTask = async (task) => {
    setSaving(true); setError(''); setNotice('');
    try { await recipesApi.completeSafetyTask(task.id); setNotice(`${task.title} recorded as complete.`); await loadSafety(); }
    catch (requestError) { setError(requestError.message || 'Safety check could not be recorded.'); }
    finally { setSaving(false); }
  };
  const toggleTask = async (task) => {
    setSaving(true); setError(''); setNotice('');
    try { await recipesApi.updateSafetyTask(task.id, { isActive: !task.isActive }); setNotice(`${task.title} ${task.isActive ? 'paused' : 'activated'}.`); await loadSafety(); }
    catch (requestError) { setError(requestError.message || 'Reminder status could not be updated.'); }
    finally { setSaving(false); }
  };

  const now = Date.now();
  return <div className="dashboard-shell"><Sidebar /><motion.main className="recipes-page" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
    <header className="recipes-header"><div><span className="eyebrow">Kitchen standards · Your kitchen, in sync</span><h1>Recipes & food safety</h1><p>Keep every plate consistent, every ingredient traceable, and every safety check on schedule.</p></div><button type="button" className="secondary-button" onClick={load} disabled={loading}><span aria-hidden="true">↻</span> {loading ? 'Refreshing…' : 'Refresh kitchen'}</button></header>
    {error && <div className="form-message form-message--error" role="alert">{error}<button type="button" onClick={() => setError('')}>×</button></div>}
    {notice && <div className="form-message form-message--success" role="status">{notice}<button type="button" onClick={() => setNotice('')}>×</button></div>}
    {!loading && <section className="kitchen-hero" aria-label="Kitchen standards overview"><div className="kitchen-hero__copy"><span className="kitchen-hero__badge"><i /> KITCHEN CONTROL CENTER</span><h2>Make every service<br /><em>feel effortless.</em></h2><p>Recipes, prep targets, allergens and cleaning routines, all in one place.</p></div><div className="kitchen-hero__art" aria-hidden="true"><span className="kitchen-orbit kitchen-orbit--one" /><span className="kitchen-orbit kitchen-orbit--two" /><span className="kitchen-hero__plate"><i>✦</i><b>✳</b><small>CHEF&apos;S<br />STANDARD</small></span><span className="kitchen-hero__spark kitchen-hero__spark--one">✦</span><span className="kitchen-hero__spark kitchen-hero__spark--two">✧</span></div><div className="kitchen-hero__stats"><div><strong>{products.length}</strong><span>menu dishes</span></div><div><strong>{recipeReadyCount}<small>/{products.length}</small></strong><span>standards set</span><i className="kitchen-progress"><b style={{ width: `${products.length ? recipeReadyCount / products.length * 100 : 0}%` }} /></i></div><div><strong>{recipeIngredientCount}</strong><span>ingredient links</span></div><div><strong>{averagePrep}<small> min</small></strong><span>average prep target</span></div></div></section>}
    <div className="recipes-tabs" role="tablist">{canReadRecipes && <button role="tab" aria-selected={tab === 'recipes'} className={tab === 'recipes' ? 'active' : ''} onClick={() => setTab('recipes')}><span aria-hidden="true">✦</span> Recipe standards</button>}{canReadSafety && <button role="tab" aria-selected={tab === 'safety'} className={tab === 'safety' ? 'active' : ''} onClick={() => setTab('safety')}><span aria-hidden="true">✓</span> Cleaning & checks{tasks.some((task) => task.isActive && new Date(task.nextDueAt).getTime() <= now) && <i className="recipes-tabs__alert" aria-label="Tasks due" />}</button>}</div>
    {loading ? <div className="recipes-empty">Loading kitchen standards…</div> : tab === 'recipes' && canReadRecipes ? <section className="recipe-layout">
      <aside className="recipe-list"><header className="recipe-list__header"><span className="eyebrow">MENU LIBRARY</span><span className="recipe-list__count">{filteredProducts.length} dishes</span></header><h2>Build your standards</h2><p className="recipe-list__intro">Select a dish to manage its ingredients and kitchen instructions.</p><label className="recipe-search"><span aria-hidden="true">⌕</span><input type="search" value={recipeSearch} onChange={(event) => setRecipeSearch(event.target.value)} placeholder="Find a dish…" aria-label="Search menu dishes" /></label>{products.length ? <nav className="recipe-list__items" aria-label="Menu dishes">{filteredProducts.map((product, index) => { const ready = Boolean(product.recipeIngredients?.length || product.recipeInstructions?.trim()); return <button key={product.id} className={String(product.id) === String(selectedId) ? 'active' : ''} onClick={() => selectProduct(product)}><span className="recipe-dish-thumb"><img src={recipeImage(product)} alt="" loading="lazy" onError={(event) => { event.currentTarget.src = '/menu/chickpea-bowl-photo.jpg'; }} /></span><span className="recipe-list__details"><strong>{product.name}</strong><small>{product.recipeIngredients?.length || 0} ingredients <i /> {product.prepTimeMinutes} min</small></span><span className={`recipe-list__state${ready ? ' is-ready' : ''}`} title={ready ? 'Standard set' : 'Standard needs setup'}>{ready ? '✓' : '•'}</span></button>; })}{!filteredProducts.length && <p className="recipe-list__empty">No dishes match “{recipeSearch}”.</p>}</nav> : <p className="recipe-list__empty">Add menu products before creating recipes.</p>}<div className="recipe-list__foot"><span aria-hidden="true">✦</span><p><strong>{products.length - recipeReadyCount} dishes need a standard</strong><small>Set ingredients and prep notes to keep service consistent.</small></p></div></aside>
      {selectedProduct ? <form className="recipe-editor" onSubmit={saveRecipe}>
        <header><div><span className="recipe-editor__eyebrow"><i /> DISH STANDARD · #{String(selectedProduct.id).padStart(3, '0')}</span><h2>{selectedProduct.name}</h2><p>Changes apply to future orders. Existing orders keep their ingredient snapshot.</p></div><span className="recipe-prep"><small>PREP TARGET</small><strong>{selectedProduct.prepTimeMinutes}<i> min</i></strong></span></header>
        <div className="recipe-editor__meta"><span className={recipe.ingredients.length ? 'is-complete' : ''}><i>{recipe.ingredients.length ? '✓' : '1'}</i>{recipe.ingredients.length} ingredients linked</span><span className={recipe.allergens.trim() ? 'is-complete' : ''}><i>{recipe.allergens.trim() ? '✓' : '2'}</i>{recipe.allergens.trim() ? `${recipe.allergens.split(',').filter((item) => item.trim()).length} allergens noted` : 'Allergen info'}</span><span className={recipe.instructions.trim() ? 'is-complete' : ''}><i>{recipe.instructions.trim() ? '✓' : '3'}</i>{recipe.instructions.trim() ? 'Prep standard added' : 'Prep instructions'}</span></div>
        <section className="recipe-ingredients"><div className="recipe-section-title"><div><h3>Ingredients per serving</h3><p>Quantities use each stock item's unit.</p></div>{canEditRecipes && <button type="button" className="secondary-button" onClick={addIngredient}>+ Add ingredient</button>}</div>
          {recipe.ingredients.map((line, index) => {
            const item = inventory.find((entry) => String(entry.id) === String(line.inventoryItemId));
            return <div className="recipe-ingredient" key={`${selectedProduct.id}-${index}`}><select disabled={!canEditRecipes} value={line.inventoryItemId} onChange={(event) => changeIngredient(index, 'inventoryItemId', event.target.value)} required><option value="">Choose inventory item</option>{inventory.map((option) => <option key={option.id} value={option.id}>{option.name} · {option.sku}</option>)}</select><input aria-label={`Amount for ${item?.name || 'ingredient'}`} disabled={!canEditRecipes} type="number" min="0.001" step="0.001" value={line.quantity} onChange={(event) => changeIngredient(index, 'quantity', event.target.value)} required /><span>{item?.unit || 'unit'}</span>{canEditRecipes && <button type="button" className="recipe-remove" onClick={() => removeIngredient(index)} aria-label="Remove ingredient">×</button>}</div>;
          })}
          {!recipe.ingredients.length && <div className="recipe-first-ingredient"><span aria-hidden="true">＋</span><div><strong>Start with the ingredients</strong><p>No recipe is linked yet. Add ingredient quantities per serving so every order deducts the right stock.</p></div>{canEditRecipes && <button type="button" className="secondary-button" onClick={addIngredient} disabled={!inventory.length}>Add first ingredient</button>}</div>}
        </section>
        <label className="recipe-field">Allergens<input disabled={!canEditRecipes} value={recipe.allergens} onChange={(event) => setRecipe((current) => ({ ...current, allergens: event.target.value }))} placeholder="e.g. milk, peanuts, wheat" /><small>Separate allergens with commas so service staff can check a dish before confirming.</small></label>
        <label className="recipe-field">Preparation standard<textarea disabled={!canEditRecipes} rows="6" maxLength="5000" value={recipe.instructions} onChange={(event) => setRecipe((current) => ({ ...current, instructions: event.target.value }))} placeholder="Steps, temperatures, plating and quality checks" /></label>
        <footer className="recipe-actions">{canEditRecipes && <button type="submit" className="primary-button" disabled={saving}>{saving ? 'Saving…' : 'Save recipe standard'}</button>}<button type="button" className="secondary-button" onClick={() => setPdfDialog(true)}>Download protected PDF</button></footer>
        {pdfDialog && <div className="recipe-pdf-overlay" role="dialog" aria-modal="true" aria-labelledby="recipe-pdf-title"><section><button className="recipe-pdf-close" type="button" onClick={() => { setPdfDialog(false); setPdfPassword(''); setPdfPasswordConfirm(''); }}>×</button><span className="eyebrow">Secure recipe copy</span><h3 id="recipe-pdf-title">Password-protect PDF</h3><p>Choose a password of at least 8 characters. The password is used to encrypt this download and is not saved in the ERP.</p><label>PDF password<input type="password" autoComplete="new-password" minLength="8" maxLength="127" value={pdfPassword} onChange={(event) => setPdfPassword(event.target.value)} /></label><label>Confirm password<input type="password" autoComplete="new-password" minLength="8" maxLength="127" value={pdfPasswordConfirm} onChange={(event) => setPdfPasswordConfirm(event.target.value)} /></label><footer><button type="button" className="secondary-button" onClick={closePdfDialog}>Cancel</button><button type="button" className="primary-button" disabled={saving || !pdfPassword || !pdfPasswordConfirm} onClick={downloadRecipePdf}>{saving ? 'Preparing…' : 'Download PDF'}</button></footer></section></div>}
      </form> : <div className="recipes-empty">Choose a menu dish to view its recipe.</div>}
    </section> : tab === 'safety' && canReadSafety ? <section className="safety-layout">
      {canManageSafety && <form className="safety-create" onSubmit={saveSafetyTask}><span className="eyebrow">{editingSafetyId ? 'Edit reminder' : 'New reminder'}</span><h2>Cleaning schedule</h2><label>Task<input required maxLength="120" value={taskForm.title} onChange={(event) => setTaskForm({ ...taskForm, title: event.target.value })} placeholder="Sanitize prep surfaces" /></label><label>Area<input required maxLength="80" value={taskForm.area} onChange={(event) => setTaskForm({ ...taskForm, area: event.target.value })} placeholder="Hot kitchen" /></label><label>Instructions<textarea maxLength="1000" value={taskForm.instructions} onChange={(event) => setTaskForm({ ...taskForm, instructions: event.target.value })} placeholder="What should staff check?" /></label><label>Repeat every (hours)<input required type="number" min="1" max="8760" value={taskForm.intervalHours} onChange={(event) => setTaskForm({ ...taskForm, intervalHours: event.target.value })} /></label><button className="primary-button" disabled={saving}>{saving ? 'Saving…' : editingSafetyId ? 'Save reminder' : 'Add cleaning reminder'}</button>{editingSafetyId && <button type="button" className="secondary-button safety-cancel-edit" onClick={() => { setEditingSafetyId(null); setTaskForm(blankSafety); }}>Stop editing</button>}</form>}
      <div className="safety-tasks"><header><div><span className="eyebrow">Live checklist</span><h2>Due checks</h2></div><span>{tasks.filter((task) => task.isActive && new Date(task.nextDueAt).getTime() <= now).length} due</span></header>
        {tasks.length ? tasks.map((task) => {
          const overdue = task.isActive && new Date(task.nextDueAt).getTime() <= now;
          return <article className={`safety-task${overdue ? ' safety-task--due' : ''}${!task.isActive ? ' safety-task--paused' : ''}`} key={task.id}><div className="safety-task__content"><div><span className="safety-area">{task.area}</span><span className={`safety-state${overdue ? ' is-due' : ''}`}>{!task.isActive ? 'Paused' : overdue ? 'Due now' : 'Scheduled'}</span></div><h3>{task.title}</h3>{task.instructions && <p>{task.instructions}</p>}<small>Repeat every {task.intervalHours}h · Due {when(task.nextDueAt)}</small>{task.logs?.[0] && <small>Last checked {when(task.logs[0].completedAt)} by {task.logs[0].user.fullName}{task.logs[0].note ? ` · ${task.logs[0].note}` : ''}</small>}</div><div className="safety-task__actions">{canCompleteSafety && task.isActive && <button className="primary-button" disabled={saving} onClick={() => completeTask(task)}>Mark checked</button>}{canManageSafety && <><button className="secondary-button" disabled={saving} onClick={() => { setEditingSafetyId(task.id); setTaskForm({ title: task.title, area: task.area, instructions: task.instructions || '', intervalHours: String(task.intervalHours) }); }}>{'Edit'}</button><button className="secondary-button" disabled={saving} onClick={() => toggleTask(task)}>{task.isActive ? 'Pause' : 'Activate'}</button></>}</div></article>;
        }) : <div className="recipes-empty">No cleaning reminders have been created yet.</div>}
      </div>
    </section> : <div className="recipes-empty">You do not have access to these kitchen records.</div>}
  </motion.main></div>;
}
