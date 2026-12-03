import { useState } from 'react';
import { formatCurrency } from '@/lib/format';
import './quote-terms.css';

const items = ['Deslocamento', 'Mão de obra', 'Peças'] as const;
const fields = ['travel', 'labor', 'parts'] as const;
const money = (cents: number) => formatCurrency(cents / 100);
export const cents = (value: number | string | null) =>
  Math.round(Number(value) * 100);
export const formLabel = (choice: number) =>
  choice === 0 ? 'Pix' : 'Cartão em ' + choice + 'x';

function instalments(amount: number, count: number) {
  if (count < 2) return money(amount);
  const base = Math.floor(amount / count),
    extra = amount % count;
  if (!extra) return count + ' × ' + money(base);
  return (
    extra +
    ' × ' +
    money(base + 1) +
    ' e ' +
    (count - extra) +
    ' × ' +
    money(base)
  );
}
export function TermsSummary({
  amounts,
  rates,
  choice,
  entryCents,
}: {
  amounts: number[];
  rates: number[];
  choice?: number;
  entryCents?: number;
}) {
  const deposits = amounts.map((value, i) =>
    Math.round((value * rates[i]) / 100),
  );
  const entry = entryCents ?? deposits.reduce((a, b) => a + b, 0);
  const total = amounts.reduce((a, b) => a + b, 0),
    balance = total - entry;
  return (
    <div className="quote-terms">
      <h4>Como fica o pagamento</h4>
      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>Valor</th>
            <th>Na entrada</th>
          </tr>
        </thead>
        <tbody>
          {items.map(
            (item, i) =>
              amounts[i] > 0 && (
                <tr key={item}>
                  <th scope="row">{item}</th>
                  <td>{money(amounts[i])}</td>
                  <td>
                    {rates[i]}% · {money(deposits[i])}
                  </td>
                </tr>
              ),
          )}
        </tbody>
      </table>
      <div className="quote-totals">
        <div>
          <span>
            Entrada na contratação{entry > 0 && balance > 0 ? ' · Pix' : ''}
          </span>
          <strong>{money(entry)}</strong>
        </div>
        <div>
          <span>Saldo no aceite final</span>
          <strong>{money(balance)}</strong>
        </div>
      </div>
      {choice != null && (
        <p>
          <strong>
            {balance > 0 ? 'Saldo' : 'Entrada'} · {formLabel(choice)}
          </strong>{' '}
          — {instalments(balance || entry, choice)}
        </p>
      )}
    </div>
  );
}

export function PaymentFields() {
  const [values, setValues] = useState(['', '', '']);
  const [rates, setRates] = useState([0, 0, 0]);
  const [choices, setChoices] = useState([0]);
  const amounts = values.map(cents);
  return (
    <>
      <fieldset className="quote-prices">
        <legend>Valores e entrada por item</legend>
        <p>
          Informe o preço de cada item e quanto o cliente deve depositar ao
          contratar. Use 0% para deixar o item para o final.
        </p>
        {items.map((name, i) => (
          <div className="quote-price-row" key={name}>
            <label>
              {name} (R$)
              <input
                type="number"
                name={fields[i]}
                min="0"
                max="99999999.99"
                step=".01"
                placeholder="0,00"
                value={values[i]}
                onChange={(e) =>
                  setValues(
                    values.map((v, j) => (i === j ? e.target.value : v)),
                  )
                }
              />
            </label>
            <label>
              Entrada de {name.toLowerCase()} (%)
              <input
                type="number"
                required
                name={fields[i] + '_pct'}
                min="0"
                max="100"
                step="1"
                value={rates[i]}
                onChange={(e) =>
                  setRates(
                    rates.map((v, j) => (i === j ? Number(e.target.value) : v)),
                  )
                }
              />
            </label>
          </div>
        ))}
      </fieldset>
      <fieldset className="quote-methods">
        <legend>Formas que você oferece</legend>
        <p>
          Se houver entrada e saldo, a entrada será por Pix. O cliente escolhe
          abaixo como pagar o saldo. Com um único pagamento, a escolha vale para
          o total.
        </p>
        <div>
          {Array.from({ length: 13 }, (_, choice) => (
            <label key={choice}>
              <input
                type="checkbox"
                name="forma"
                value={choice}
                checked={choices.includes(choice)}
                onChange={(e) =>
                  setChoices(
                    e.target.checked
                      ? [...choices, choice]
                      : choices.filter((v) => v !== choice),
                  )
                }
              />
              {choice === 0 ? 'Pix' : choice + 'x'}
            </label>
          ))}
        </div>
        <small>
          As opções de 1x a 12x são no cartão. O preço informado é o total que o
          cliente vai aprovar.
        </small>
      </fieldset>
      {amounts.some((v) => v > 0) && (
        <TermsSummary
          amounts={amounts}
          rates={rates}
          choice={choices.length === 1 ? choices[0] : undefined}
        />
      )}
      <p>
        O aceite registra o combinado. A cobrança pelo Instalei ainda está
        indisponível.
      </p>
    </>
  );
}
